# Certainty-review calibration pilot — 2026-12-24

## Purpose

Before reviewing certainty across all 230 denominations × 30 quick-mode
questions, test whether the two-role review design is workable and whether the
two judgements stay distinct in practice:

1. **Evidence assessor** judges whether the recorded citation basis supports the
   recorded answer. It does not rate certainty or tolerance.
2. **Certainty reviewer** judges how firmly the denomination holds the recorded
   answer, with the old certainty/tolerance labels, evidence grades and
   source-class labels hidden. It does not propose answers or tolerance values.

This is a calibration pilot, not a production data change. It does not write to
D1, `data/`, `precomputed/` or `seed.sql`.

## Sample

Twelve quick-mode denominations selected for contrast:

| ID | Denomination | Why it is in the pilot |
| --- | --- | --- |
| DENOM_190 | Jehovah's Witnesses | all 30 answers `Certain`; no inferred basis |
| DENOM_032 | Roman Catholic Church (Latin Rite) | mostly `Certain`; no inferred basis |
| DENOM_144 | Southern Baptist Convention | mixed certainty; some inferred rows |
| DENOM_001 | The Apostolic Church (Early Church) | no `Certain`; 25 `Pretty Sure` |
| DENOM_004 | Nazarenes | all 30 inferred bases; no `Certain` |
| DENOM_083 | Petrobrusians | all 30 inferred bases |
| DENOM_010 | Nicolaitans | 29 inferred bases + 1 silence; hostile-source context |
| DENOM_006 | Elchasaites | mixed inferred bases |
| DENOM_094 | Free Spirit (Brethren of the Free Spirit) | 11 silences; silence-heavy |
| DENOM_078 | Subbotniks | 16 `Certain`; 4 silences; no inferred basis |
| DENOM_044 | Cathars (Albigensians) | predominantly `Certain`/`Pretty Sure` |
| DENOM_192 | Christian Science | all `Certain` or `Pretty Sure` |

Each packet contains the 30 quick-mode questions for one denomination, in quiz
order. Evidence packets cover all 30 rows, including blank answers (silences).
Certainty packets omit blank-answer rows: the two valid silence pairs
(`Not Sure` + `Discerning`, `Certain` + `Opposed`) couple certainty to tolerance,
so certainty cannot be re-rated for a silence without also re-rating tolerance.
Silence evidence is still assessed in the evidence pass; silence certainty is
analysed separately, not given a pseudo-independent certainty score.

Double-rating subset: **DENOM_190, DENOM_144, DENOM_010, DENOM_094**. A second,
independent rater (`r2`) receives the same packet for its role and must not see
`r1`'s output or any derived analysis.

## Hard separation rules

- Each rater may read only its own role rubric and its assigned packet, plus
  write its own output JSON.
- Raters must not query D1, the TSV masters, other packets, other ratings,
  reports, or the web. The pilot is a desk assessment of the recorded dossier as
  supplied.
- Evidence packets include the recorded citation class and inferred-basis flag
  (the evidence assessor must judge support and can flag misclassification).
  They never include old certainty or tolerance.
- Certainty packets include the question, selected option(s), denomination
  profile, and unscored evidence excerpts. They never include old certainty,
  tolerance, evidence grades, `source_strength`, `is_inferred`, or the evidence
  assessor's output.
- The orchestrator may join ratings with stored labels only after both roles
  have produced all outputs.

## Outputs

- `packets/evidence/<DENOM>.md`, `packets/certainty/<DENOM>.md`
- `ratings/evidence/<DENOM>__r1.json`, `ratings/certainty/<DENOM>__r1.json`
- `ratings/evidence/<DENOM>__r2.json`, `ratings/certainty/<DENOM>__r2.json`
  for the double-rated denominations
- `pilot_report.md` and `pilot_summary.json` after analysis

## Calibration analysis

- Evidence `r1`/`r2`: quadratic weighted kappa on 0–4, exact and within-one
  agreement, support-label agreement, grade means by expected basis type.
- Certainty `r1`/`r2`: quadratic weighted kappa on 0–3, exact and adjacent
  agreement, transition counts.
- Across roles (using `r1`): Spearman association between evidence grade and
  proposed certainty; proposed certainty vs current certainty transition
  matrix; disagreement flags; per-denomination movement.
- Safety/quality lists: `Certain`/`Pretty Sure` with evidence grade 0–1 (thin
  support); `Leaning`/`Not Sure` with evidence grade 3–4 (strong dossier, low
  held-stance certainty); large old→proposed certainty moves; flag frequencies
  and unlikely evidence grades for silences/inferred rows.
- Agreement on only four denominations is a direction check, not a precise
  reliability estimate. Both roles use the same model family in this pilot, so
  agreement is procedural rather than cross-human; this limitation is reported.

## Promotion rule

No rating changes production data in this pilot. A later full run should be
separately approved, should preserve old and proposed certainty side by side,
and should not auto-apply proposed labels. Tolerance is out of scope.
