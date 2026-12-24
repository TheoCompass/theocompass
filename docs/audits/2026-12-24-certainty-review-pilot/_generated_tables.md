# Certainty-review calibration pilot — generated tables

Coverage: 12 denominations, 360 evidence items, 338 certainty-reviewable answered items, 22 silences excluded from certainty only. Double-rated denominations: DENOM_010, DENOM_094, DENOM_144, DENOM_190.

## Reliability on the double-rated subset

| Judgement | n | Exact % | Within 1 % | Quadratic weighted κ | Spearman ρ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Evidence grade (0–4, r1 vs r2) | 120 | 78.30 | 99.20 | 0.91 | 0.92 |
| Certainty (0–3, r1 vs r2) | 107 | 76.60 | 99.10 | 0.83 | 0.85 |

## Distributions (r1)

| Scale | Distribution | Mean |
| --- | --- | ---: |
| Evidence grade (all 360) | {0: 4, 1: 72, 2: 120, 3: 78, 4: 86} | 2.47 |
| Evidence grade (answered 338) | 338 items — see associations below | 2.52 |
| Old certainty (answered 338) | {'Certain': 109, 'Pretty Sure': 126, 'Leaning': 64, 'Not Sure': 39} | 1.90 |
| Proposed certainty (answered 338) | {'Certain': 104, 'Pretty Sure': 142, 'Leaning': 78, 'Not Sure': 14} | 1.99 |

## Old vs proposed certainty (answered rows)

| Metric | Value |
| --- | ---: |
| Exact agreement | 55.30% |
| Within 1 label | 96.40% |
| Quadratic weighted κ | 0.67 |
| Spearman ρ | 0.68 |
| Same / up / down | 187 / 88 / 63 |


Transition matrix (rows old, columns proposed):

| Old \ Proposed | Not Sure | Leaning | Pretty Sure | Certain |
| --- | ---: | ---: | ---: | ---: |
| Not Sure | 10 | 20 | 9 | 0 |
| Leaning | 4 | 34 | 26 | 0 |
| Pretty Sure | 0 | 21 | 72 | 33 |
| Certain | 0 | 3 | 35 | 71 |

## Evidence ↔ certainty (answered rows)

- Spearman ρ(evidence grade, old certainty) = 0.76
- Spearman ρ(evidence grade, proposed certainty) = 0.80


| Certainty label | Mean evidence grade (old label) | Mean evidence grade (proposed label) |
| --- | ---: | ---: |

| Not Sure | 1.33 | 0.93 |
| Leaning | 1.62 | 1.47 |
| Pretty Sure | 2.44 | 2.44 |
| Certain | 3.56 | 3.62 |

## Quality lists

- **Old Pretty Sure/Certain with evidence 0–1:** 12
- **Proposed Pretty Sure/Certain with evidence 0–1:** 8
- **Old Not Sure/Leaning with evidence 3–4:** 4
- **Proposed Not Sure/Leaning with evidence 3–4:** 2
- **Old Certain with evidence <4:** 37

## Per-denomination summary

| Denom | Name | Ans | Sil | Ev mean | Old cert mean | New cert mean | Δ | Old Certain% | New Certain% | Double |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |

| DENOM_190 | Jehovah's Witnesses | 30 | 0 | 3.73 | 3.00 | 2.77 | -0.23 | 100.00 | 76.70 | yes |
| DENOM_032 | Roman Catholic Church (Latin Rite) | 30 | 0 | 3.57 | 2.90 | 2.70 | -0.20 | 90.00 | 70.00 |  |
| DENOM_144 | Southern Baptist Convention | 29 | 1 | 3.10 | 2.21 | 2.28 | 0.07 | 44.80 | 44.80 | yes |
| DENOM_001 | The Apostolic Church (Early Church) | 30 | 0 | 2.60 | 1.83 | 1.83 | 0.00 | 0.00 | 10.00 |  |
| DENOM_004 | Nazarenes | 30 | 0 | 1.47 | 0.80 | 1.17 | 0.37 | 0.00 | 0.00 |  |
| DENOM_083 | Petrobrusians | 30 | 0 | 1.87 | 1.83 | 2.07 | 0.23 | 0.00 | 23.30 |  |
| DENOM_010 | Nicolaitans | 29 | 1 | 1.43 | 0.00 | 1.10 | 1.10 | 0.00 | 0.00 | yes |
| DENOM_006 | Elchasaites | 28 | 2 | 1.67 | 1.14 | 1.50 | 0.36 | 0.00 | 3.60 |  |
| DENOM_094 | Free Spirit (Brethren of the Free Spirit) | 19 | 11 | 1.87 | 2.00 | 2.21 | 0.21 | 0.00 | 42.10 | yes |
| DENOM_078 | Subbotniks | 26 | 4 | 2.47 | 2.27 | 1.73 | -0.54 | 46.20 | 7.70 |  |
| DENOM_044 | Cathars (Albigensians) | 29 | 1 | 2.40 | 2.41 | 1.97 | -0.45 | 48.30 | 24.10 |  |
| DENOM_192 | Christian Science | 28 | 2 | 3.50 | 2.46 | 2.64 | 0.18 | 46.40 | 67.90 |  |

## Basis types

| Recorded basis | Items | Answered | Silences | Ev mean | Old cert mean | New cert mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |

| written_only | 230 | 221 | 9 | 3.05 | 2.40 | 2.31 |
| mixed | 37 | 37 | 0 | 1.57 | 0.97 | 1.35 |
| inferred_only | 93 | 80 | 13 | 1.41 | 0.95 | 1.41 |
| none | 0 | 0 | 0 | n/a | n/a | n/a |

## Validation warnings

None.
