#!/usr/bin/env python3
"""Analyse the blinded full quick-mode certainty review.

Reads the full-review manifest, both roles' independent ratings, and the local D1
snapshot (read-only) for the stored old certainty/tolerance labels and source
class metadata. Writes `pilot_summary.json` and `pilot_report.md`. It never
writes to D1, masters, or generated outputs.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from certainty_review_analysis_common import *  # noqa: F401,F403
from certainty_review_archive import ensure_review_docs

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = (
    ROOT
    / "theocompass-api/.wrangler/state/v3/d1/miniflare-D1DatabaseObject"
    / "a4b154f275a5cc440041f7e1f696fc3cc7d291d84640eec28d1fdd356ab1cab4.sqlite"
)
DEFAULT_OUT = ensure_review_docs() / "audits/2026-12-24-certainty-review-full"

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()

    data = load_review_rows(args.out, args.db, normalize_support=True)
    manifest = data["manifest"]
    denom_rows = data["denom_rows"]
    denom_ids = data["denom_ids"]
    double_ids = data["double_ids"]
    warnings = data["warnings"]
    ev = data["ev"]
    ce = data["ce"]
    old = data["old"]
    rows = data["rows"]
    decided_rows = data["decided_rows"]
    silent_rows = data["silent_rows"]


    # Coverage / distribution summaries.
    def counter(items: list[dict], role: str, key: str) -> dict:
        return dict(sorted(Counter(it[key] for it in items).items()))

    ev_all_r1 = [r["evidence"] for r in rows]
    ce_all_r1 = [r["certainty"] for r in decided_rows]
    ev_double_r1 = [r["evidence"] for r in rows if r["denom_id"] in double_ids]
    ce_double_r1 = [r["certainty"] for r in decided_rows if r["denom_id"] in double_ids]
    ev_double_r2 = [
        ev[(r["denom_id"], "r2")]["items"][r["qid"]]
        for r in rows
        if r["denom_id"] in double_ids
    ]
    ce_double_r2 = [
        ce[(r["denom_id"], "r2")]["items"][r["qid"]]
        for r in decided_rows
        if r["denom_id"] in double_ids
    ]
    ev_agreement = agreement(
        [x["evidence_grade"] for x in ev_double_r1],
        [x["evidence_grade"] for x in ev_double_r2],
    )
    ce_agreement = agreement(
        [CERT_VALUES[x["certainty"]] for x in ce_double_r1],
        [CERT_VALUES[x["certainty"]] for x in ce_double_r2],
    )

    # Old vs proposed certainty.
    old_values = [CERT_VALUES[r["old_certainty"]] for r in decided_rows]
    new_values = [CERT_VALUES[r["certainty"]["certainty"]] for r in decided_rows]
    transition = {
        old_label: {new_label: 0 for new_label in CERT_LABELS}
        for old_label in CERT_LABELS
    }
    for r in decided_rows:
        transition[r["old_certainty"]][r["certainty"]["certainty"]] += 1
    delta = [new - old for new, old in zip(new_values, old_values)]
    old_vs_new = {
        "n": len(decided_rows),
        "old_distribution": dict(Counter(r["old_certainty"] for r in decided_rows)),
        "proposed_distribution": dict(
            Counter(r["certainty"]["certainty"] for r in decided_rows)
        ),
        "old_mean": mean([float(x) for x in old_values]),
        "proposed_mean": mean([float(x) for x in new_values]),
        "mean_delta": mean([float(x) for x in delta]),
        "same": sum(x == 0 for x in delta),
        "up": sum(x > 0 for x in delta),
        "down": sum(x < 0 for x in delta),
        "exact_pct": round(100 * sum(x == 0 for x in delta) / len(decided_rows), 1),
        "within_one_pct": round(
            100 * sum(abs(x) <= 1 for x in delta) / len(decided_rows), 1
        ),
        "qwk": quadratic_weighted_kappa(old_values, new_values, 4),
        "spearman": spearman(
            [float(x) for x in old_values], [float(x) for x in new_values]
        ),
        "transition": transition,
    }

    # Evidence vs certainty associations (answered rows only).
    grades = [float(r["evidence"]["evidence_grade"]) for r in decided_rows]
    old_vals_float = [float(x) for x in old_values]
    new_vals_float = [float(x) for x in new_values]
    grade_by_old = defaultdict(list)
    grade_by_new = defaultdict(list)
    for r in decided_rows:
        grade_by_old[r["old_certainty"]].append(r["evidence"]["evidence_grade"])
        grade_by_new[r["certainty"]["certainty"]].append(r["evidence"]["evidence_grade"])
    ev_vs_ce = {
        "n": len(decided_rows),
        "evidence_mean": mean(grades),
        "evidence_spearman_old_certainty": spearman(grades, old_vals_float),
        "evidence_spearman_proposed_certainty": spearman(grades, new_vals_float),
        "mean_evidence_grade_by_old_certainty": {
            label: mean(grade_by_old[label]) for label in CERT_LABELS
        },
        "mean_evidence_grade_by_proposed_certainty": {
            label: mean(grade_by_new[label]) for label in CERT_LABELS
        },
    }

    def item_ref(r: dict) -> dict:
        return {
            "item": f"{r['denom_id']}|{r['qid']}",
            "evidence_grade": r["evidence"]["evidence_grade"],
            "support": r["evidence"]["support"],
            "basis": r["evidence"]["basis"],
            "old_certainty": r["old_certainty"],
            "proposed_certainty": r["certainty"]["certainty"],
            "evidence_flags": r["evidence"]["flags"],
            "certainty_flags": r["certainty"]["flags"],
        }

    weak_evidence = lambda r: r["evidence"]["evidence_grade"] <= 1
    strong_evidence = lambda r: r["evidence"]["evidence_grade"] >= 3
    old_high = lambda r: r["old_certainty"] in ("Pretty Sure", "Certain")
    new_high = lambda r: r["certainty"]["certainty"] in ("Pretty Sure", "Certain")
    old_low = lambda r: r["old_certainty"] in ("Not Sure", "Leaning")
    new_low = lambda r: r["certainty"]["certainty"] in ("Not Sure", "Leaning")
    lists = {
        "old_high_weak_evidence": [item_ref(r) for r in decided_rows if old_high(r) and weak_evidence(r)],
        "proposed_high_weak_evidence": [item_ref(r) for r in decided_rows if new_high(r) and weak_evidence(r)],
        "old_low_strong_evidence": [item_ref(r) for r in decided_rows if old_low(r) and strong_evidence(r)],
        "proposed_low_strong_evidence": [item_ref(r) for r in decided_rows if new_low(r) and strong_evidence(r)],
        "old_certain_but_not_grade_4": [
            item_ref(r)
            for r in decided_rows
            if r["old_certainty"] == "Certain" and r["evidence"]["evidence_grade"] < 4
        ],
    }

    # Basis-type totals.
    basis = {}
    for bt in ("written_only", "mixed", "inferred_only", "none"):
        subset = [r for r in rows if r["basis_type"] == bt]
        answered = [r for r in subset if r["decided"]]
        basis[bt] = {
            "items": len(subset),
            "answered": len(answered),
            "silences": len(subset) - len(answered),
            "evidence_mean": mean([float(r["evidence"]["evidence_grade"]) for r in subset]),
            "old_certainty_mean": mean(
                [float(CERT_VALUES[r["old_certainty"]]) for r in answered]
            ),
            "proposed_certainty_mean": mean(
                [float(CERT_VALUES[r["certainty"]["certainty"]]) for r in answered]
            ),
        }

    # Per-denomination table.
    per_denom = []
    for d in denom_ids:
        all_rows = [r for r in rows if r["denom_id"] == d]
        ans = [r for r in all_rows if r["decided"]]
        rec = {
            "id": d,
            "name": next(x["name"] for x in denom_rows if x["id"] == d),
            "answers": len(ans),
            "silences": len(all_rows) - len(ans),
            "evidence_mean": mean([float(r["evidence"]["evidence_grade"]) for r in all_rows]),
            "old_certainty_mean": mean(
                [float(CERT_VALUES[r["old_certainty"]]) for r in ans]
            ),
            "proposed_certainty_mean": mean(
                [float(CERT_VALUES[r["certainty"]["certainty"]]) for r in ans]
            ),
            "old_certain_pct": round(
                100 * sum(r["old_certainty"] == "Certain" for r in ans) / len(ans), 1
            ),
            "proposed_certain_pct": round(
                100 * sum(r["certainty"]["certainty"] == "Certain" for r in ans) / len(ans),
                1,
            ),
            "mean_delta": mean(
                [
                    float(CERT_VALUES[r["certainty"]["certainty"]])
                    - float(CERT_VALUES[r["old_certainty"]])
                    for r in ans
                ]
            ),
            "double_rated": d in double_ids,
        }
        if d in double_ids:
            ev_r2 = [ev[(d, "r2")]["items"][r["qid"]] for r in all_rows]
            ce_r2 = [ce[(d, "r2")]["items"][r["qid"]] for r in ans]
            rec["evidence_r2_mean"] = mean([float(x["evidence_grade"]) for x in ev_r2])
            rec["certainty_r2_mean"] = mean(
                [float(CERT_VALUES[x["certainty"]]) for x in ce_r2]
            )
            for role_key, a_list, b_list in (
                (
                    "evidence",
                    [x["evidence_grade"] for x in [r["evidence"] for r in all_rows]],
                    [x["evidence_grade"] for x in ev_r2],
                ),
                (
                    "certainty",
                    [CERT_VALUES[r["certainty"]["certainty"]] for r in ans],
                    [CERT_VALUES[x["certainty"]] for x in ce_r2],
                ),
            ):
                rec[f"{role_key}_r1_r2_exact_pct"] = round(
                    100 * sum(a == b for a, b in zip(a_list, b_list)) / len(a_list), 1
                )
                rec[f"{role_key}_r1_r2_qwk"] = quadratic_weighted_kappa(
                    a_list, b_list, 5 if role_key == "evidence" else 4
                )
        per_denom.append(rec)

    # Aggregate signal lists.
    evidence_flag_counts = Counter(
        flag for r in rows for flag in r["evidence"].get("flags", [])
    )
    certainty_flag_counts = Counter(
        flag for r in decided_rows for flag in r["certainty"].get("flags", [])
    )
    confidence = {
        "evidence_r1": dict(Counter(x["reviewer_confidence"] for x in ev_all_r1)),
        "evidence_r2": dict(Counter(x["reviewer_confidence"] for x in ev_double_r2)),
        "certainty_r1": dict(Counter(x["reviewer_confidence"] for x in ce_all_r1)),
        "certainty_r2": dict(Counter(x["reviewer_confidence"] for x in ce_double_r2)),
    }
    silent_evidence = {
        "n": len(silent_rows),
        "grade_distribution": dict(
            sorted(Counter(r["evidence"]["evidence_grade"] for r in silent_rows).items())
        ),
        "mean": mean([float(r["evidence"]["evidence_grade"]) for r in silent_rows]),
        "items": [
            {
                "item": f"{r['denom_id']}|{r['qid']}",
                "evidence_grade": r["evidence"]["evidence_grade"],
                "support": r["evidence"]["support"],
                "basis": r["evidence"]["basis"],
                "old_certainty": r["old_certainty"],
                "old_tolerance": r["old_tolerance"],
            }
            for r in silent_rows
        ],
    }

    summary = {
        "pilot": manifest["pilot"],
        "scope": "quick",
        "coverage": {
            "denominations": len(denom_ids),
            "denominations_double_rated": sorted(double_ids),
            "evidence_items": len(rows),
            "certainty_reviewable_items": len(decided_rows),
            "silence_rows_excluded_from_certainty": len(silent_rows),
        },
        "evidence": {
            "n": len(rows),
            "grade_distribution": dict(
                sorted(Counter(r["evidence"]["evidence_grade"] for r in rows).items())
            ),
            "mean": mean([float(r["evidence"]["evidence_grade"]) for r in rows]),
            "support_distribution": counter(
                [r["evidence"] for r in rows], "evidence", "support"
            ),
            "basis_distribution": counter(
                [r["evidence"] for r in rows], "evidence", "basis"
            ),
            "flags": dict(evidence_flag_counts.most_common()),
        },
        "certainty": {
            "n": len(decided_rows),
            "proposed_distribution": dict(
                Counter(r["certainty"]["certainty"] for r in decided_rows)
            ),
            "proposed_mean": mean(
                [float(CERT_VALUES[r["certainty"]["certainty"]]) for r in decided_rows]
            ),
            "old_distribution": old_vs_new["old_distribution"],
            "old_mean": old_vs_new["old_mean"],
            "flags": dict(certainty_flag_counts.most_common()),
        },
        "agreement_double_rated": {
            "evidence_r1_r2": ev_agreement,
            "certainty_r1_r2": ce_agreement,
        },
        "old_vs_proposed_certainty": old_vs_new,
        "evidence_vs_certainty": ev_vs_ce,
        "quality_lists": lists,
        "basis_types": basis,
        "silences_evidence_only": silent_evidence,
        "per_denomination": per_denom,
        "reviewer_confidence": confidence,
        "validation_warnings": warnings,
    }
    (args.out / "review_summary.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(json.dumps({"summary": str(args.out / "review_summary.json"), "warnings": len(warnings)}, indent=2))

    # --- Minimal deterministic Markdown tables; narrative is added by the pilot lead. ---
    md = []
    md.append("# Certainty-review full quick-mode run — generated tables\n")
    c = summary["coverage"]
    md.append(
        f"Coverage: {c['denominations']} denominations, {c['evidence_items']} evidence items, "
        f"{c['certainty_reviewable_items']} certainty-reviewable answered items, "
        f"{c['silence_rows_excluded_from_certainty']} silences excluded from certainty only. "
        f"Double-rated denominations: {', '.join(c['denominations_double_rated'])}.\n"
    )
    md.append("## Reliability on the double-rated subset\n")
    md.append(
        "| Judgement | n | Exact % | Within 1 % | Quadratic weighted κ | Spearman ρ |\n"
        "| --- | ---: | ---: | ---: | ---: | ---: |\n"
        f"| Evidence grade (0–4, r1 vs r2) | {ev_agreement['n']} | {fmt(ev_agreement['exact_pct'])} | "
        f"{fmt(ev_agreement['within_one_pct'])} | {fmt(ev_agreement['qwk'])} | {fmt(ev_agreement['spearman'])} |\n"
        f"| Certainty (0–3, r1 vs r2) | {ce_agreement['n']} | {fmt(ce_agreement['exact_pct'])} | "
        f"{fmt(ce_agreement['within_one_pct'])} | {fmt(ce_agreement['qwk'])} | {fmt(ce_agreement['spearman'])} |\n"
    )
    md.append("## Distributions (r1)\n")
    md.append(
        "| Scale | Distribution | Mean |\n| --- | --- | ---: |\n"
        f"| Evidence grade (all {len(rows)}) | {summary['evidence']['grade_distribution']} | {fmt(summary['evidence']['mean'])} |\n"
        f"| Evidence grade (answered {len(decided_rows)}) | {summary['evidence_vs_certainty']['n']} items — see associations below | {fmt(ev_vs_ce['evidence_mean'])} |\n"
        f"| Old certainty (answered {len(decided_rows)}) | {summary['certainty']['old_distribution']} | {fmt(summary['certainty']['old_mean'])} |\n"
        f"| Proposed certainty (answered {len(decided_rows)}) | {summary['certainty']['proposed_distribution']} | {fmt(summary['certainty']['proposed_mean'])} |\n"
    )
    md.append("## Old vs proposed certainty (answered rows)\n")
    md.append(
        "| Metric | Value |\n| --- | ---: |\n"
        f"| Exact agreement | {fmt(old_vs_new['exact_pct'])}% |\n"
        f"| Within 1 label | {fmt(old_vs_new['within_one_pct'])}% |\n"
        f"| Quadratic weighted κ | {fmt(old_vs_new['qwk'])} |\n"
        f"| Spearman ρ | {fmt(old_vs_new['spearman'])} |\n"
        f"| Same / up / down | {old_vs_new['same']} / {old_vs_new['up']} / {old_vs_new['down']} |\n"
    )
    md.append("\nTransition matrix (rows old, columns proposed):\n")
    md.append("| Old \\ Proposed | " + " | ".join(CERT_LABELS) + " |")
    md.append("| --- | " + " | ".join(["---:"] * len(CERT_LABELS)) + " |")
    for old_label in CERT_LABELS:
        md.append(
            "| "
            + old_label
            + " | "
            + " | ".join(str(transition[old_label][x]) for x in CERT_LABELS)
            + " |"
        )
    md.append("\n## Evidence ↔ certainty (answered rows)\n")
    md.append(
        f"- Spearman ρ(evidence grade, old certainty) = {fmt(ev_vs_ce['evidence_spearman_old_certainty'])}\n"
        f"- Spearman ρ(evidence grade, proposed certainty) = {fmt(ev_vs_ce['evidence_spearman_proposed_certainty'])}\n"
    )
    md.append(
        "\n| Certainty label | Mean evidence grade (old label) | Mean evidence grade (proposed label) |\n"
        "| --- | ---: | ---: |\n"
    )
    for label in CERT_LABELS:
        md.append(
            f"| {label} | {fmt(ev_vs_ce['mean_evidence_grade_by_old_certainty'][label])} | "
            f"{fmt(ev_vs_ce['mean_evidence_grade_by_proposed_certainty'][label])} |"
        )
    md.append("\n## Quality lists\n")
    for key, label in (
        ("old_high_weak_evidence", "Old Pretty Sure/Certain with evidence 0–1"),
        ("proposed_high_weak_evidence", "Proposed Pretty Sure/Certain with evidence 0–1"),
        ("old_low_strong_evidence", "Old Not Sure/Leaning with evidence 3–4"),
        ("proposed_low_strong_evidence", "Proposed Not Sure/Leaning with evidence 3–4"),
        ("old_certain_but_not_grade_4", "Old Certain with evidence <4"),
    ):
        md.append(f"- **{label}:** {len(lists[key])}")
    md.append("\n## Per-denomination summary\n")
    md.append(
        "| Denom | Name | Ans | Sil | Ev mean | Old cert mean | New cert mean | Δ | Old Certain% | New Certain% | Double |\n"
        "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |\n"
    )
    for r in per_denom:
        md.append(
            f"| {r['id']} | {r['name']} | {r['answers']} | {r['silences']} | "
            f"{fmt(r['evidence_mean'])} | {fmt(r['old_certainty_mean'])} | "
            f"{fmt(r['proposed_certainty_mean'])} | {fmt(r['mean_delta'])} | "
            f"{fmt(r['old_certain_pct'])} | {fmt(r['proposed_certain_pct'])} | "
            f"{'yes' if r['double_rated'] else ''} |"
        )
    md.append("\n## Basis types\n")
    md.append(
        "| Recorded basis | Items | Answered | Silences | Ev mean | Old cert mean | New cert mean |\n"
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |\n"
    )
    for bt in ("written_only", "mixed", "inferred_only", "none"):
        x = basis[bt]
        md.append(
            f"| {bt} | {x['items']} | {x['answered']} | {x['silences']} | "
            f"{fmt(x['evidence_mean'])} | {fmt(x['old_certainty_mean'])} | "
            f"{fmt(x['proposed_certainty_mean'])} |"
        )
    md.append("\n## Validation warnings\n")
    if warnings:
        for w in warnings:
            md.append(f"- {w}")
    else:
        md.append("None.")
    md.append("")
    (args.out / "_generated_tables.md").write_text("\n".join(md), encoding="utf-8")


if __name__ == "__main__":
    main()
