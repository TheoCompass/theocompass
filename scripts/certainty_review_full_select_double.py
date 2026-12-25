#!/usr/bin/env python3
"""Select the double-rated subset for the full certainty review.

The selection is deterministic and combines:
  * a random cross-section stratified across evidence-mean quartiles;
  * the densest low-evidence cases (grade 0-1 count); and
  * the densest inferred-only cases.

Reads the full-review manifest and r1 evidence ratings plus the local D1
read-only snapshot. Updates the manifest's `double_rated_ids` and per-row
`double_rated` flags, and writes `r2_selection.json` with the selection basis.
No D1 data is written.
"""

from __future__ import annotations

import argparse
import json
import random
import sqlite3
from collections import defaultdict
from pathlib import Path

from certainty_review_archive import ensure_review_docs, load_ratings

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = (
    ROOT
    / "theocompass-api/.wrangler/state/v3/d1/miniflare-D1DatabaseObject"
    / "a4b154f275a5cc440041f7e1f696fc3cc7d291d84640eec28d1fdd356ab1cab4.sqlite"
)
DEFAULT_OUT = ensure_review_docs() / "audits/2026-12-24-certainty-review-full"
SEED = 20261224


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--per-quartile", type=int, default=5)
    parser.add_argument("--targeted", type=int, default=10, help="5 low-evidence + 5 inferred-heavy")
    args = parser.parse_args()
    manifest = json.loads((args.out / "manifest.json").read_text(encoding="utf-8"))
    ids = [d["id"] for d in manifest["denominations"]]
    if len(ids) != 230:
        raise SystemExit(f"Expected 230 denominations, found {len(ids)}")

    # Per-denomination r1 evidence facts.
    mean_by_id: dict[str, float] = {}
    low_by_id: dict[str, int] = {}
    evidence_ratings = load_ratings(args.out, "evidence")
    for d in ids:
        filename = f"{d}__r1.json"
        if filename not in evidence_ratings:
            raise SystemExit(
                f"Missing r1 evidence rating: {args.out / 'ratings_evidence.jsonl'} ({filename})"
            )
        items = evidence_ratings[filename]["items"]
        grades = [int(item["evidence_grade"]) for item in items]
        mean_by_id[d] = sum(grades) / len(grades)
        low_by_id[d] = sum(g <= 1 for g in grades)

    # Inferred-only count per denomination (all recorded answer citations inferred).
    inferred_flags: dict[str, list[bool]] = defaultdict(list)
    db = sqlite3.connect(f"file:{args.db}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    try:
        for r in db.execute(
            "SELECT row_id, is_inferred FROM source_refs "
            "WHERE table_name = 'denomination_answers' AND field_name = 'answer'"
        ):
            inferred_flags[r["row_id"].split("|", 1)[0]].append(bool(r["is_inferred"]))
    finally:
        db.close()
    inferred_only = {
        d: sum(1 for q, flags in inferred_flags.items() if q.startswith(d + "|") and flags and all(flags))
        for d in ids
    }

    rng = random.Random(SEED)
    ordered = sorted(ids, key=lambda d: (mean_by_id[d], d))
    n = len(ordered)
    bounds = [round(n * k / 4) for k in range(5)]
    random_sample: list[dict] = []
    for q in range(4):
        group = ordered[bounds[q] : bounds[q + 1]]
        picks = rng.sample(group, min(args.per_quartile, len(group)))
        for d in picks:
            random_sample.append({"id": d, "stratum": f"evidence_mean_q{q + 1}", "evidence_mean": round(mean_by_id[d], 3)})
    selected = {x["id"] for x in random_sample}

    low_rank = sorted(ids, key=lambda d: (-low_by_id[d], mean_by_id[d], d))
    inferred_rank = sorted(ids, key=lambda d: (-inferred_only[d], mean_by_id[d], d))
    targeted: list[dict] = []
    half = args.targeted // 2
    for reason, ranking, count, score in (
        ("low_evidence", low_rank, half, low_by_id),
        ("inferred_heavy", inferred_rank, args.targeted - half, inferred_only),
    ):
        for d in ranking:
            if len([x for x in targeted if x["reason"] == reason]) >= count:
                break
            if d in selected:
                continue
            selected.add(d)
            targeted.append({"id": d, "reason": reason, "score": score[d], "evidence_mean": round(mean_by_id[d], 3)})

    double_ids = sorted(selected)
    if len(double_ids) != len(random_sample) + len(targeted):
        raise SystemExit("Selection bookkeeping mismatch")
    manifest["double_rated_ids"] = double_ids
    for row in manifest["denominations"]:
        row["double_rated"] = row["id"] in selected
    (args.out / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    result = {
        "seed": SEED,
        "total": len(double_ids),
        "random_stratified": random_sample,
        "targeted": targeted,
        "double_rated_ids": double_ids,
    }
    (args.out / "r2_selection.json").write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"double_rated": len(double_ids), "random": len(random_sample), "targeted": len(targeted)}, indent=2))


if __name__ == "__main__":
    main()
