# Certainty-review calibration pilot — results

Date: 2026-12-24
Status: pilot complete; findings informed the full review. Final labels were applied to local D1 and the master TSV in commit `a88ba52`.
Artifacts: `pilot_summary.json` (machine-readable), `_generated_tables.md`, `ratings_certainty.jsonl`, and `ratings_evidence.jsonl` — all inside `../audit-artifacts.tar.gz` (extraction instructions in [docs/README.md](../../README.md#audit-artifacts)). Rubrics: [Certainty](../rubrics/RUBRIC_CERTAINTY.md) and [Evidence](../rubrics/RUBRIC_EVIDENCE.md). Review packets were not retained; regenerate them with `python3 scripts/certainty_review_pilot_packets.py`.

## What was tested

The pilot checked whether two separate judgements can be made from the same
recorded dossier without one anchoring the other:

- **Evidence assessor** — whether the stored citations actually support the
  recorded answer (0–4, plus support/basis/flags). Did not rate certainty.
- **Certainty reviewer** — how firmly the denomination holds the recorded
  answer (Not Sure → Leaning → Pretty Sure → Certain). Saw unscored evidence
  excerpts, not the old certainty, tolerance, evidence grade, `source_strength`,
  or `is_inferred`.

Twelve contrastive quick-mode denominations were reviewed by `r1`
(360 evidence items; 338 answered items for certainty, with 22 silence rows
excluded because certainty and tolerance are coupled for silences).
Four denominations (DENOM_010, DENOM_094, DENOM_144, DENOM_190) were double-rated
by an isolated `r2` (120 evidence items, 107 certainty items). Each rater read
only its own rubric and packet. There was **no D1, TSV, seed, or precomputed
write**.

## 1. Reliability of the role separation (double-rated subset)

| Judgement | n | Exact | Within one | Quadratic weighted κ | Spearman ρ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Evidence grade 0–4, r1 vs r2 | 120 | 78.3% | 99.2% | **0.91** | 0.92 |
| Certainty 0–3, r1 vs r2 | 107 | 76.6% | 99.1% | **0.83** | 0.85 |

The two judgement scales were applied consistently enough to proceed with the
design: evidence grading is especially reproducible; certainty is slightly less
so, which is expected for a interpretive 4-point label. This is agreement between
isolated runs of the same model family, not cross-human validation, and covers
only four denominations. It is a direction check, not a precise reliability
estimate.

## 2. What the evidence assessor found (r1, n = 360)

Mean evidence grade **2.47 / 4**.

| Grade | 0 | 1 | 2 | 3 | 4 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| Items | 4 | 72 | 120 | 78 | 86 |

- Support: 164 supports, 120 partially supports, 72 weak, 3 none, 1 contradicts.
- Basis: 156 direct, 88 indirect, 91 inferred-only, 21 silence basis, 4 none.
- Most frequent evidence flags: partial coverage (148), inference unstated (80),
  inference overreach (79), no usable source (19), single source (16).
- Inferred-only rows remain substantially thinner than directly sourced rows:

| Recorded basis | Items | Evidence mean | Old certainty mean | Proposed certainty mean |
| --- | ---: | ---: | ---: | ---: |
| written only | 230 | 3.05 | 2.40 | 2.31 |
| mixed | 37 | 1.57 | 0.97 | 1.35 |
| inferred only | 93 | 1.41 | 0.95 | 1.41 |
| none | 0 | — | — | — |

- Silence evidence is assessed independently: 22 silence rows, evidence mean
  **1.73** (grades: 0×1, 1×12, 2×3, 3×4, 4×2). A blank answer is not a free
  evidence pass.

## 3. What happened to certainty (338 answered rows)

| Certainty | Old | Proposed |
| --- | ---: | ---: |
| Certain | 109 | 104 |
| Pretty Sure | 126 | 142 |
| Leaning | 64 | 78 |
| Not Sure | 39 | 14 |
| **Mean (0–3)** | **1.90** | **1.99** |

Old vs proposed: 187 same, 88 moved up, 63 moved down; exact agreement 55.3%,
within one label 96.4%, QWK 0.67, Spearman 0.68.

This is **not a blanket downgrade** as the old source-capped model might
suggest. Certainty shifted modestly firmer on average (+0.09), with movement in
both directions. Under the pilot definition (“how firmly is this held?”), some
old low labels look like source-strength penalties rather than genuine
uncertainty about what the tradition holds; conversely, 35 old `Certain` rows
became `Pretty Sure` and 3 became `Leaning`.

Evidence grade aligns with proposed certainty a little more strongly than with
the old labels (Spearman **0.80 vs 0.76**). Mean evidence grade by proposed
certainty is monotonic: Not Sure 0.93, Leaning 1.47, Pretty Sure 2.44,
Certain 3.62.

### Quality signals

| Signal | Old | Proposed |
| --- | ---: | ---: |
| Pretty Sure/Certain with evidence 0–1 | 12 | **8** |
| Not Sure/Leaning with evidence 3–4 | 4 | **2** |
| Old Certain with evidence < 4 | 37 of 109 old Certain rows | — |

Of the 12 old high-certainty/weak-evidence rows, 11 moved down to Leaning and
one remained Pretty Sure (DENOM_094|ESC_07). The eight high-certainty/weak-
evidence rows under the proposal are a partly different set: DENOM_144 (2),
DENOM_004 (1), DENOM_010 (2), DENOM_006 (2), DENOM_094 (1). These are review
candidates, not automatic demotions: certainty concerns the denomination’s
stance, evidence grade concerns the quality of our dossier.

### Per-denomination movement

| Denom | Answers | Silences | Evidence mean | Old certainty mean | Proposed mean | Δ | Old Certain% → Proposed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| DENOM_190 Jehovah’s Witnesses | 30 | 0 | 3.73 | 3.00 | 2.77 | −0.23 | 100 → 76.7 |
| DENOM_032 Roman Catholic Church | 30 | 0 | 3.57 | 2.90 | 2.70 | −0.20 | 90 → 70.0 |
| DENOM_144 Southern Baptist Convention | 29 | 1 | 3.10 | 2.21 | 2.28 | +0.07 | 44.8 → 44.8 |
| DENOM_001 Apostolic Church (Early Church) | 30 | 0 | 2.60 | 1.83 | 1.83 | 0.00 | 0 → 10.0 |
| DENOM_004 Nazarenes | 30 | 0 | 1.47 | 0.80 | 1.17 | +0.37 | 0 → 0 |
| DENOM_083 Petrobrusians | 30 | 0 | 1.87 | 1.83 | 2.07 | +0.23 | 0 → 23.3 |
| DENOM_010 Nicolaitans | 29 | 1 | 1.43 | 0.00 | 1.10 | **+1.10** | 0 → 0 |
| DENOM_006 Elchasaites | 28 | 2 | 1.67 | 1.14 | 1.50 | +0.36 | 0 → 3.6 |
| DENOM_094 Free Spirit | 19 | 11 | 1.87 | 2.00 | 2.21 | +0.21 | 0 → 42.1 |
| DENOM_078 Subbotniks | 26 | 4 | 2.47 | 2.27 | 1.73 | **−0.54** | 46.2 → 7.7 |
| DENOM_044 Cathars | 29 | 1 | 2.40 | 2.41 | 1.97 | −0.45 | 48.3 → 24.1 |
| DENOM_192 Christian Science | 28 | 2 | 3.50 | 2.46 | 2.64 | +0.18 | 46.4 → 67.9 |

The largest movements run in both directions: DENOM_010 rises from all Not Sure
to a mixed Leaning/Pretty Sure distribution; DENOM_078 drops from mostly
Pretty Sure/Certain to mostly Leaning. This is evidence against simply relabeling
everything upward.

## 4. Recommendation

Proceed to a separately approved full quick-mode run, in batches, because:

1. Evidence grading is reliable enough to serve as an independent signal.
2. Certainty re-rating produces meaningful rather than uniform movement, and
   evidence alignment improves slightly.
3. The old labels embed source-strength caps; the pilot supports separating
   certainty (how firmly held) from evidence quality (how well sourced).

For the full run: preserve old and proposed certainty side by side, do **not**
auto-apply labels, exclude silences from certainty review (keep evidence review
of them), and double-rate a random cross-section (including low-evidence and
inferred-heavy cases) to monitor drift. Tolerance remains out of scope.

## 5. Limitations

- Same model family for r1/r2; agreement is procedural, not human-expert
  validation.
- Only 4 denominations were double-rated; per-denomination estimates are noisy.
- Ratings judge the stored dossier/packets, not fresh verification of live
  sources.
- Certainty is not rated for the 22 silence rows; silence evidence is separate.
- The pilot measured calibration; it did not test whether adopting proposed
  labels improves downstream denomination alignment, and did not apply any.

## Reproduce

```bash
python3 scripts/certainty_review_pilot_packets.py
python3 scripts/certainty_review_pilot_analysis.py
```

The packet generator reads the local D1 copy at
`theocompass-api/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/a4b154f275a5cc440041f7e1f696fc3cc7d291d84640eec28d1fdd356ab1cab4.sqlite`
(read-only); the analysis script validates all 32 rating files, joins stored old
labels only after ratings are collected, and writes `pilot_summary.json` plus
`_generated_tables.md`. Analysis exited 0 with 0 validation warnings.
