#!/usr/bin/env python3
"""Generate blinded packets for the full quick-mode certainty review.

Reads the local D1 SQLite state (read-only) and writes paired Markdown packets:
one for the Evidence Assessor and one for the Certainty Reviewer. The certainty
packet deliberately omits old certainty/tolerance and all source-class labels.
No D1 table or master data file is written.

Usage:
  python3 scripts/certainty_review_full_packets.py \
      --out docs/audits/2026-12-24-certainty-review-full

Optional `--double-ids` records the independently double-rated subset in the
manifest; a second reviewer is only run for those denominations.
"""

from __future__ import annotations

import argparse
import json
import sqlite3
from pathlib import Path

from certainty_review_archive import ensure_review_docs, load_ratings


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = (
    ROOT
    / "theocompass-api/.wrangler/state/v3/d1/miniflare-D1DatabaseObject"
    / "a4b154f275a5cc440041f7e1f696fc3cc7d291d84640eec28d1fdd356ab1cab4.sqlite"
)
DEFAULT_OUT = ensure_review_docs() / "audits/2026-12-24-certainty-review-full"


def clean(value: object) -> str:
    return " ".join(str(value or "").split())


def read_rows(db: sqlite3.Connection) -> tuple[list[str], dict]:
    denom_ids = [
        row["id"] for row in db.execute("SELECT id FROM denominations ORDER BY id")
    ]
    quick_ids = [
        row["id"]
        for row in db.execute(
            "SELECT id FROM questions WHERE include_quick = 1 ORDER BY display_order_quick, id"
        )
    ]
    questions = {
        row["id"]: dict(row)
        for row in db.execute(
            "SELECT id, full_text FROM questions WHERE include_quick = 1"
        )
    }
    options = {
        row["id"]: dict(row)
        for row in db.execute(
            "SELECT id, question_id, answer_text, description FROM answer_options"
        )
    }
    denoms: dict[str, dict] = {}
    for denom_id in denom_ids:
        profile = db.execute(
            """SELECT id, name, family, founded_year, region_origin, description
               FROM denominations WHERE id = ?""",
            (denom_id,),
        ).fetchone()
        if profile is None:
                raise ValueError(f"Unknown denomination: {denom_id}")
        items = []
        for qid in quick_ids:
            selected = db.execute(
                """SELECT answer_text, answer_option_id, answer_option_ids
                   FROM denomination_selected_options
                   WHERE denomination_id = ? AND question_id = ?""",
                (denom_id, qid),
            ).fetchone()
            selected_ids: list[str] = []
            selected_options = []
            if selected is not None:
                raw_ids = clean(selected["answer_option_ids"])
                if raw_ids:
                    selected_ids = [str(x) for x in json.loads(raw_ids)]
                elif clean(selected["answer_option_id"]):
                    selected_ids = [clean(selected["answer_option_id"])]
                for oid in selected_ids:
                    option = options.get(oid)
                    if option is None:
                        raise ValueError(f"Missing option {oid} for {denom_id}/{qid}")
                    if option["question_id"] != qid:
                        raise ValueError(f"Option {oid} belongs to {option['question_id']}, not {qid}")
                    selected_options.append(option)
            sources = [
                dict(row)
                for row in db.execute(
                    """SELECT citation_text, url, description, is_inferred, source_strength
                       FROM source_refs
                       WHERE table_name = 'denomination_answers'
                         AND row_id = ? AND field_name = 'answer'
                       ORDER BY id""",
                    (f"{denom_id}|{qid}",),
                )
            ]
            items.append(
                {
                    "qid": qid,
                    "question": clean(questions[qid]["full_text"]),
                    "answer_text": clean(selected["answer_text"]) if selected else "",
                    "blank": selected is None,
                    "selected_option_ids": selected_ids,
                    "selected_options": [
                        {
                            "id": opt["id"],
                            "answer_text": clean(opt["answer_text"]),
                            "description": clean(opt["description"]),
                        }
                        for opt in selected_options
                    ],
                    "sources": [
                        {
                            "citation": clean(src["citation_text"]),
                            "description": clean(src["description"]),
                            "url": clean(src["url"]),
                            "is_inferred": bool(src["is_inferred"]),
                            "recorded_class": "inferred"
                            if src["is_inferred"]
                            else clean(src["source_strength"]) or "secondary",
                        }
                        for src in sources
                    ],
                }
            )
        denoms[denom_id] = {"profile": dict(profile), "items": items}
    return quick_ids, denoms


def profile_lines(profile: dict) -> list[str]:
    return [
        f"- **ID:** {profile['id']}",
        f"- **Name:** {clean(profile['name'])}",
        f"- **Family:** {clean(profile['family'])}",
        f"- **Founded:** {clean(profile['founded_year'])}",
        f"- **Region of origin:** {clean(profile['region_origin'])}",
        f"- **Description:** {clean(profile['description'])}",
    ]


def option_lines(item: dict) -> list[str]:
    if not item["selected_options"]:
        return ["- _none (blank answer)_"]
    out = []
    for opt in item["selected_options"]:
        out.append(f"- `{opt['id']}` — **{opt['answer_text']}** — {opt['description']}")
    return out


def evidence_source_lines(sources: list[dict]) -> list[str]:
    if not sources:
        return ["- _No citations on file._"]
    out = []
    for i, src in enumerate(sources, 1):
        url = f" URL: <{src['url']}>" if src["url"] else " URL: none"
        detail = f" — {src['description']}" if src["description"] else ""
        out.append(
            f"{i}. **[{src['recorded_class']}]** \"{src['citation']}\"{detail}{url}"
        )
    return out


def certainty_source_lines(sources: list[dict]) -> list[str]:
    if not sources:
        return ["- _No evidence on file._"]
    out = []
    for i, src in enumerate(sources, 1):
        url = f" URL: <{src['url']}>" if src["url"] else ""
        detail = f" — {src['description']}" if src["description"] else ""
        out.append(f"{i}. \"{src['citation']}\"{detail}{url}")
    return out


def evidence_packet(denom_id: str, profile: dict, items: list[dict]) -> str:
    lines = [
        f"# Evidence Assessor packet — {denom_id}",
        "",
        "**Role:** Evidence Assessor · **Reviewer label:** `r1` · **Full review v1 · 2026-12-24**",
        "",
        "Read `docs/audits/rubrics/RUBRIC_EVIDENCE.md` (relative to the repo root) before rating. Judge only whether the recorded",
        "citations support the recorded answer. Do not rate certainty or tolerance.",
        "Do not read other packets, ratings, D1, the TSV masters, or the web.",
        "",
        "## Denomination profile",
        *profile_lines(profile),
        "",
        "## Items (30, quiz order)",
    ]
    for i, item in enumerate(items, 1):
        lines.extend(
            [
                "",
                f"### E{i:02d} · {item['qid']}",
                f"**Question:** {item['question']}",
                "",
                f"**Recorded answer:** {item['answer_text'] if not item['blank'] else '_blank — recorded silence_'}",
                "",
                "**Selected options:**",
                *option_lines(item),
                "",
                f"**Recorded citations ({len(item['sources'])}):**",
                *evidence_source_lines(item["sources"]),
            ]
        )
    lines.append("")
    return "\n".join(lines)


def certainty_packet(
    denom_id: str, profile: dict, items: list[dict], reviewable: list[tuple[int, dict]]
) -> str:
    skipped = [item["qid"] for item in items if item["blank"]]
    lines = [
        f"# Certainty Reviewer packet — {denom_id}",
        "",
        "**Role:** Certainty Reviewer · **Reviewer label:** `r1` · **Full review v1 · 2026-12-24**",
        "",
        "Read `docs/audits/rubrics/RUBRIC_CERTAINTY.md` (relative to the repo root) before rating. Rate only how firmly the",
        "denomination holds the recorded answer. Do not rate tolerance. Blank-answer",
        "rows are excluded; do not add them. Do not read other packets, ratings, D1,",
        "the TSV masters, or the web.",
        "",
        "## Denomination profile",
        *profile_lines(profile),
        "",
        f"## Reviewable items ({len(reviewable)}); skipped blank-answer rows: "
        + (", ".join(f"`{q}`" for q in skipped) if skipped else "none"),
    ]
    for j, (_i, item) in enumerate(reviewable, 1):
        lines.extend(
            [
                "",
                f"### C{j:02d} · {item['qid']}",
                f"**Question:** {item['question']}",
                "",
                f"**Recorded answer:** {item['answer_text']}",
                "",
                "**Selected options:**",
                *option_lines(item),
                "",
                f"**Evidence on file (unscored excerpts; {len(item['sources'])}):**",
                *certainty_source_lines(item["sources"]),
            ]
        )
    lines.append("")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument(
        "--double-ids",
        default="",
        help="comma-separated denomination ids selected for an independent r2",
    )
    args = parser.parse_args()
    if not args.db.exists():
        raise SystemExit(f"Local D1 SQLite not found: {args.db}")
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "packets/evidence").mkdir(parents=True, exist_ok=True)
    (args.out / "packets/certainty").mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(f"file:{args.db}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    try:
        quick_ids, denoms = read_rows(db)
    finally:
        db.close()
    manifest = {
        "pilot": "certainty-review-full",
        "scope": "quick",
        "quick_question_ids": quick_ids,
        "denominations": [],
        "double_rated_ids": [x for x in args.double_ids.split(",") if x],
        "role_rules": [
            "evidence: judge citation support only; no certainty/tolerance",
            "certainty: blank-answer rows excluded; no old labels, evidence grade, source_strength, or is_inferred",
            "raters read only own packet + own rubric",
        ],
    }
    for denom_id in denoms:
        profile = denoms[denom_id]["profile"]
        items = denoms[denom_id]["items"]
        reviewable = [(i, item) for i, item in enumerate(items) if not item["blank"]]
        (args.out / "packets/evidence" / f"{denom_id}.md").write_text(
            evidence_packet(denom_id, profile, items), encoding="utf-8"
        )
        (args.out / "packets/certainty" / f"{denom_id}.md").write_text(
            certainty_packet(denom_id, profile, items, reviewable), encoding="utf-8"
        )
        manifest["denominations"].append(
            {
                "id": denom_id,
                "name": clean(profile["name"]),
                "evidence_items": len(items),
                "certainty_items": len(reviewable),
                "blank_qids": [item["qid"] for item in items if item["blank"]],
                "double_rated": denom_id in manifest["double_rated_ids"],
            }
        )
    (args.out / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(
        json.dumps(
            {
                "written_to": str(args.out),
                "denominations": len(denoms),
                "evidence_items": 30 * len(denoms),
                "certainty_items": sum(d["certainty_items"] for d in manifest["denominations"]),
                "double_rated_ids": manifest["double_rated_ids"],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
