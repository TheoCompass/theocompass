'"'"'Use by the certainty-review analysis scripts; never writes data.'"'"'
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
    normalize_support: bool = False,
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
            if normalize_support and it.get("support") == "partial_supports":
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

def load_review_rows(out: Path, db_path: Path, normalize_support: bool = False) -> dict:
    """Load manifest, independent ratings, and stored metadata for one review."""
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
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
                out, "evidence", d, reviewer, expected_evidence, warnings
            )
            ce[(d, reviewer)] = load_rating(
                out, "certainty", d, reviewer, expected_certainty[d], warnings
            )

    # Stored metadata is joined only after all independent ratings are loaded.
    db = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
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

    return {
        "manifest": manifest,
        "denom_rows": denom_rows,
        "denom_ids": denom_ids,
        "double_ids": double_ids,
        "warnings": warnings,
        "ev": ev,
        "ce": ce,
        "old": old,
        "rows": rows,
        "decided_rows": decided_rows,
        "silent_rows": silent_rows,
    }
