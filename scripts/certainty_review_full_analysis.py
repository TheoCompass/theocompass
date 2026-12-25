#!/usr/bin/env python3
"""Analyse the blinded full quick-mode certainty review.

Reads the full-review manifest, both roles' independent ratings, and the local D1
snapshot (read-only) for the stored old certainty/tolerance labels and source
class metadata. Writes `pilot_summary.json` and `pilot_report.md`. It never
writes to D1, masters, or generated outputs.
"""

from __future__ import annotations

import argparse
import json
import math
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path

from certainty_review_archive import ensure_review_docs, load_ratings

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = (
    ROOT
    / "theocompass-api/.wrangler/state/v3/d1/miniflare-D1DatabaseObject"
    / "a4b154f275a5cc440041f7e1f696fc3cc7d291d84640eec28d1fdd356ab1cab4.sqlite"
)
DEFAULT_OUT = ensure_review_docs() / "audits/2026-12-24-certainty-review-full"

CERT_LABELS = ["Not Sure", "Leaning", "Pretty Sure", "Certain"]
CERT_VALUES = {label: i for i, label in enumerate(CERT_LABELS)}
SUPPORT_VALUES = {"supports", "partially_supports", "weak", "none", "contradicts", "unclear"}
BASIS_VALUES = {"direct", "indirect", "inferred_only", "silence_basis", "none"}
EVIDENCE_FLAGS = {
    "partial_coverage",
    "inference_unstated",
    "inference_overreach",
    "source_contradicts",
    "source_hostile_or_polemic",
    "late_or_secondhand",
    "single_source",
    "citation_mismatch",
    "no_usable_source",
    "recorded_class_questionable",
    "other",
}
CERTAINTY_FLAGS = {
    "official_vs_practice_ambiguous",
    "mixed_or_contested",
    "thin_context",
    "inference_only",
    "dossier_conflict",
    "body_may_not_address_question",
    "scope_or_qualification",
    "other",
}
CONFIDENCE_VALUES = {"high", "medium", "low"}


def mean(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 3) if values else None


def rank(values: list[float]) -> list[float]:
    order = sorted(range(len(values)), key=lambda i: values[i])
    ranks = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        avg = (i + j) / 2 + 1
        for k in range(i, j + 1):
            ranks[order[k]] = avg
        i = j + 1
    return ranks


def pearson(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) < 2 or len(xs) != len(ys):
        return None
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    dx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    dy = math.sqrt(sum((y - my) ** 2 for y in ys))
    if dx == 0 or dy == 0:
        return None
    return round(num / (dx * dy), 3)


def spearman(xs: list[float], ys: list[float]) -> float | None:
    return pearson(rank(xs), rank(ys))


def quadratic_weighted_kappa(a: list[int], b: list[int], k: int) -> float | None:
    """k = number of categories; values must be 0..k-1."""
    if not a or len(a) != len(b):
        return None
    n = len(a)
    hist_a = [0] * k
    hist_b = [0] * k
    observed = [[0] * k for _ in range(k)]
    for x, y in zip(a, b):
        observed[x][y] += 1
        hist_a[x] += 1
        hist_b[y] += 1
    num = den = 0.0
    for i in range(k):
        for j in range(k):
            w = ((i - j) ** 2) / ((k - 1) ** 2)
            num += w * observed[i][j]
            den += w * (hist_a[i] * hist_b[j] / n)
    if den == 0:
        return None
    return round(1 - num / den, 3)


def agreement(a: list[int], b: list[int]) -> dict:
    n = len(a)
    k = (max(max(a), max(b)) + 1) if a and b else 0
    exact = sum(x == y for x, y in zip(a, b))
    within1 = sum(abs(x - y) <= 1 for x, y in zip(a, b))
    return {
        "n": n,
        "exact": exact,
        "exact_pct": round(100 * exact / n, 1) if n else None,
        "within_one": within1,
        "within_one_pct": round(100 * within1 / n, 1) if n else None,
        "qwk": quadratic_weighted_kappa(a, b, k) if k else None,
        "spearman": spearman([float(x) for x in a], [float(x) for x in b]),
    }


def check_allowed(value: object, allowed: set[str], where: str, warnings: list[str]) -> bool:
    if not isinstance(value, str) or value not in allowed:
        warnings.append(f"{where}: unexpected value {value!r}")
        return False
    return True


def load_rating(
    out: Path,
    role: str,
    denom_id: str,
    reviewer: str,
    expected_qids: list[str],
    warnings: list[str],
) -> dict:
    filename = f"{denom_id}__{reviewer}.json"
    ratings = load_ratings(out, role)
    if filename not in ratings:
        raise SystemExit(f"Missing rating: {out / f'ratings_{role}.jsonl'} ({filename})")
    obj = ratings[filename]
    path = out / "ratings" / role / filename
    where = f"{role}/{denom_id}/{reviewer}"
    if obj.get("role") != role:
        warnings.append(f"{where}: role={obj.get('role')!r}")
    if obj.get("denomination_id") != denom_id:
        warnings.append(f"{where}: denomination_id={obj.get('denomination_id')!r}")
    if obj.get("reviewer_label") != reviewer:
        warnings.append(f"{where}: reviewer_label={obj.get('reviewer_label')!r}")
    items = obj.get("items")
    if not isinstance(items, list):
        raise SystemExit(f"{path}: items must be a list")
    qids = [it.get("qid") for it in items if isinstance(it, dict)]
    if qids != expected_qids:
        missing = [q for q in expected_qids if q not in qids]
        extra = [q for q in qids if q not in expected_qids]
        if missing or extra or len(qids) != len(set(qids)):
            raise SystemExit(
                f"{path}: qid mismatch; missing={missing} extra={extra} "
                f"count={len(qids)}"
            )
        warnings.append(f"{where}: qids are a permutation, not packet order")
    by_qid = {}
    for i, it in enumerate(items, 1):
        w = f"{where}[{i}:{it.get('qid')}]"
        rationale = it.get("rationale", "")
        if not isinstance(rationale, str) or len(rationale.split()) < 12:
            warnings.append(f"{w}: short/missing rationale")
        if role == "evidence":
            g = it.get("evidence_grade")
            if not isinstance(g, int) or isinstance(g, bool) or g not in range(5):
                raise SystemExit(f"{w}: evidence_grade invalid: {g!r}")
            # Merge the one observed spelling variant from free-form rater output
            # into the rubric's canonical support label.
            if it.get("support") == "partial_supports":
                it["support"] = "partially_supports"
            check_allowed(it.get("support"), SUPPORT_VALUES, f"{w}.support", warnings)
            check_allowed(it.get("basis"), BASIS_VALUES, f"{w}.basis", warnings)
            flags = it.get("flags")
            if not isinstance(flags, list):
                warnings.append(f"{w}: flags is not a list")
                flags = []
            for flag in flags:
                check_allowed(flag, EVIDENCE_FLAGS, f"{w}.flag", warnings)
            check_allowed(
                it.get("reviewer_confidence"),
                CONFIDENCE_VALUES,
                f"{w}.reviewer_confidence",
                warnings,
            )
        else:
            check_allowed(it.get("certainty"), set(CERT_VALUES), f"{w}.certainty", warnings)
            flags = it.get("flags")
            if not isinstance(flags, list):
                warnings.append(f"{w}: flags is not a list")
                flags = []
            for flag in flags:
                check_allowed(flag, CERTAINTY_FLAGS, f"{w}.flag", warnings)
            check_allowed(
                it.get("reviewer_confidence"),
                CONFIDENCE_VALUES,
                f"{w}.reviewer_confidence",
                warnings,
            )
        by_qid[it.get("qid")] = it
    return {"path": str(path), "items": by_qid}


def fmt(value: object) -> str:
    if value is None:
        return "n/a"
    if isinstance(value, float):
        return f"{value:.2f}"
    return str(value)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    manifest = json.loads((args.out / "manifest.json").read_text(encoding="utf-8"))
    quick_ids: list[str] = manifest["quick_question_ids"]
    denom_rows = manifest["denominations"]
    denom_ids = [d["id"] for d in denom_rows]
    double_ids = set(manifest["double_rated_ids"])
    expected_evidence = quick_ids
    expected_certainty = {
        d["id"]: [q for q in quick_ids if q not in set(d["blank_qids"])]
        for d in denom_rows
    }

    warnings: list[str] = []
    ev: dict[tuple[str, str], dict] = {}
    ce: dict[tuple[str, str], dict] = {}
    for d in denom_ids:
        for reviewer in (["r1", "r2"] if d in double_ids else ["r1"]):
            ev[(d, reviewer)] = load_rating(
                args.out, "evidence", d, reviewer, expected_evidence, warnings
            )
            ce[(d, reviewer)] = load_rating(
                args.out, "certainty", d, reviewer, expected_certainty[d], warnings
            )

    # Stored metadata is joined only after all independent ratings are loaded.
    db = sqlite3.connect(f"file:{args.db}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    try:
        old = {
            (r["denomination_id"], r["question_id"]): {
                "certainty": r["certainty"],
                "tolerance": r["tolerance"],
            }
            for r in db.execute(
                "SELECT denomination_id, question_id, certainty, tolerance "
                "FROM denomination_answers"
            )
            if r["denomination_id"] in denom_ids
        }
        source_inferred: dict[str, list[bool]] = defaultdict(list)
        for r in db.execute(
            "SELECT row_id, is_inferred FROM source_refs "
            "WHERE table_name = 'denomination_answers' AND field_name = 'answer'"
        ):
            denom_id = r["row_id"].split("|", 1)[0]
            if denom_id in denom_ids:
                source_inferred[r["row_id"]].append(bool(r["is_inferred"]))
        blank_qids = {
            (d["id"], q) for d in denom_rows for q in d["blank_qids"]
        }
    finally:
        db.close()

    # Flat long-form joined records for certainty-reviewable (answered) rows.
    rows = []
    for d in denom_ids:
        for q in quick_ids:
            rid = f"{d}|{q}"
            flags = source_inferred.get(rid, [])
            if not flags:
                basis_type = "none"
            elif all(flags):
                basis_type = "inferred_only"
            elif any(flags):
                basis_type = "mixed"
            else:
                basis_type = "written_only"
            decided = (d, q) not in blank_qids
            ev1 = ev[(d, "r1")]["items"][q]
            ce1 = ce[(d, "r1")]["items"][q] if decided else None
            rows.append(
                {
                    "denom_id": d,
                    "qid": q,
                    "decided": decided,
                    "old_certainty": old[(d, q)]["certainty"],
                    "old_tolerance": old[(d, q)]["tolerance"],
                    "basis_type": basis_type,
                    "evidence": ev1,
                    "certainty": ce1,
                }
            )
    decided_rows = [r for r in rows if r["decided"]]
    silent_rows = [r for r in rows if not r["decided"]]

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
