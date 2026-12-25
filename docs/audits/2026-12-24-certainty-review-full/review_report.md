# Certainty-review full quick-mode run — 2026-12-24

**Status: final labels applied to local D1 and the master TSV in commit `a88ba52`.** Precomputed outputs and the SQL seed were regenerated locally; nothing was pushed or deployed.

This review asks two separate questions for every quick-mode answer: how strong is the cited support behind it, and how firmly does the denomination itself hold the position. It covers all **230 denominations × 30 questions**. The full machine tables and per-denomination breakdown (`_generated_tables.md`) and the structured results (`review_summary.json`) are inside the audit archive (see Artifacts below).

## Scope and method

- **Evidence quality (0–4)** was rated for all **6,900** quick-mode rows by one independent rater per denomination. **Certainty** was rated on the four-label scale (`Not Sure`, `Leaning`, `Pretty Sure`, `Certain`) for the **6,876** answered rows; the **24 blank/silence rows** were excluded from certainty scoring and scored only for evidence quality.
- Raters were blinded to the stored certainty label, evidence source-strength metadata, and inference flag. Each rater read only the shared rubric and its own denomination packet. Rationale and flags were recorded for every item.
- **30 denominations (13.0%)** were independently rated a second time (r1 vs r2) to estimate reliability. The set is 20 randomly stratified across evidence-mean quartiles plus 10 targeted low-evidence/inferred-heavy cases (seed `20261224`); see `r2_selection.json` (in the audit archive).
- All 460 r1 files and 60 r2 files parsed and matched the packet item counts. The analyzer reported **0 validation warnings** after canonicalizing 14 raw `partial_supports` spellings to `partially_supports`; no grades or labels were altered.

## Reliability on the double-rated subset

| Judgement | Items | Exact | Within 1 | Quadratic κ | Spearman ρ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Evidence grade (0–4) | 900 | 75.1% | 100.0% | 0.861 | 0.833 |
| Certainty (4 labels) | 899 | 72.2% | 99.8% | 0.769 | 0.763 |

Reliability is good at the aggregate level, but **not uniform by denomination**: per-denomination evidence κ ranges 0.12–0.93 (median 0.77), and certainty κ ranges 0.20–0.88 (median 0.65). Denominations such as `DENOM_197`, `DENOM_072`, `DENOM_061` and `DENOM_173` show weaker agreement and deserve adjudication before item-level use.

## 1. Evidence quality (r1, all quick rows)

**Distribution:** n = 6,900; mean = **2.392** (answered rows mean 2.395; silence rows mean 1.583).

| Grade | Meaning (rubric) | Items | Share |
| ---: | --- | ---: | ---: |
| 0 | No usable evidence | 30 | 0.4% |
| 1 | Weak / indirect support | 1,077 | 15.6% |
| 2 | Partial support | 3,059 | 44.3% |
| 3 | Good support | 1,627 | 23.6% |
| 4 | Strong, direct support | 1,107 | 16.0% |

- **16.0% (1,107)** of all rows receive weak/none evidence (grade 0–1); **39.6%** receive good/strong evidence (grade 3–4).
- **Source-class mix** (derived from existing `source_refs`): written-only 4,113 items (59.6%), mixed 497 (7.2%), inferred-only 2,290 (33.2%). Mean evidence grade is **2.857** for written-only, **2.038** for mixed, and **1.634** for inferred-only.
- **Rater basis labels:** direct 2,799; indirect 1,686; inferred-only 2,376; silence-basis 22; none 17. This is the rater's characterization, distinct from the existing source-class mix above.
- **Most frequent evidence flags:** `partial_coverage` 3,532; `inference_unstated` 1,128; `inference_overreach` 1,091; `single_source` 855; **`no_usable_source` 246**; **`citation_mismatch` 165**; `source_hostile_or_polemic` 125; `late_or_secondhand` 96; `source_contradicts` 44; `recorded_class_questionable` 39.

### Silences (24 rows, evidence-only)

Mean evidence grade **1.583** — 16 of 24 score 0–1 (1 at 0, 15 at 1), 2 at grade 2, 5 at grade 3, 1 at grade 4. Silence rows are excluded from certainty, but their justifying citations are weak: this is a separate cleanup queue.

## 2. Certainty: stored old vs proposed

| Label | Old stored | Proposed r1 | Change |
| --- | ---: | ---: | ---: |
| Not Sure | 149 (2.2%) | 68 (1.0%) | −81 |
| Leaning | 982 (14.3%) | 955 (13.9%) | −27 |
| Pretty Sure | 4,016 (58.4%) | 3,559 (51.8%) | −457 |
| Certain | 1,729 (25.1%) | 2,294 (33.4%) | **+565** |
| **Mean (0–3)** | **2.065** | **2.175** | **+0.110** |

Old vs proposed agreement on answered rows: **57.1% exact**, 97.2% within one label, quadratic κ **0.471**, Spearman ρ **0.481**. Of 6,876 rows: 3,929 same, **1,818 up**, **1,129 down**.

Notable transitions: `Pretty Sure → Certain` **1,053**; `Pretty Sure → Leaning` **523**; `Certain → Pretty Sure` **521**; `Leaning → Pretty Sure` 564; `Not Sure → Leaning` 72. The proposal is not a small recalibration: about two-fifths of labels move, in both directions.

### Evidence and certainty are related but not the same thing

| Certainty label | Mean evidence grade (old label) | Mean evidence grade (proposed label) |
| --- | ---: | ---: |
| Not Sure | 1.41 | 0.94 |
| Leaning | 1.78 | 1.48 |
| Pretty Sure | 2.19 | 2.19 |
| Certain | 3.31 | 3.14 |

Spearman ρ(evidence, certainty) is **0.563** under old labels and **0.617** under proposed labels. Still substantial room for high certainty with modest support (and low certainty with good support), but less conflation than before.

By source-class mix (answered rows), proposed certainty rises while evidence is held separate:

| Source-class mix | Items (all / answered) | Evidence mean (all) | Old certainty mean | Proposed certainty mean | Δ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Written-only | 4,113 / 4,102 | 2.857 | 2.345 | 2.334 | −0.011 |
| Mixed | 497 / 497 | 2.038 | 1.732 | 2.044 | **+0.312** |
| Inferred-only | 2,290 / 2,277 | 1.634 | 1.633 | 1.917 | **+0.284** |

This is the clearest signal that decoupling matters: written-only certainty is essentially unchanged, while certainty for inferred-only and mixed rows rises. It is consistent with raters no longer equating “inferred” with “lower certainty,” though it does not prove the new labels are correct.

### Quality-list checks

- High certainty (`Pretty Sure`/`Certain`) with weak evidence (grade 0–1): **637 → 537** (−100; 9.3% → 7.8% of answered rows).
- Low certainty (`Not Sure`/`Leaning`) with strong evidence (grade 3–4): **127 → 16** (−111; 1.8% → 0.2%).
- Stored `Certain` with evidence grade < 4: **878** (50.8% of old Certain labels).

The direction is coherent, but 537 proposed high-certainty rows still rest on grade 0–1 evidence, and the old labels were rarely low-certainty despite strong support. These are remediation queues, not automatic corrections.

## 3. Where the biggest moves are

Denomination-level mean certainty change: **131 up / 93 down / 6 unchanged** (median Δ +0.067). 74 denominations move by +0.30 or more; 29 move by −0.30 or less.

| Largest increases | Mean old → new | Δ | Evidence mean | Old → new Certain % |
| --- | ---: | ---: | ---: | ---: |
| `DENOM_022` Novatianists | 0.70 → 1.97 | **+1.27** | 1.83 | 0.0% → 3.3% |
| `DENOM_021` Sabellians (Modalists) | 0.63 → 1.83 | **+1.20** | 1.77 | 3.3% → 3.3% |
| `DENOM_029` Audians | 1.27 → 2.33 | **+1.07** | 1.70 | 0.0% → 40.0% |
| `DENOM_010` Nicolaitans | 0.00 → 1.03 | **+1.03** | 1.40 | 0.0% → 0.0% |
| `DENOM_072` Celtic Christianity (Historic) | 1.87 → 2.87 | **+1.00** | 1.97 | 0.0% → 86.7% |
| `DENOM_080` Western Rite Orthodox Communities | 1.93 → 2.90 | +0.97 | 1.93 | 0.0% → 93.3% |

| Largest decreases | Mean old → new | Δ | Evidence mean | Old → new Certain % |
| --- | ---: | ---: | ---: | ---: |
| `DENOM_053` Sedevacantists | 2.90 → 1.97 | **−0.93** | 2.43 | 96.7% → 10.0% |
| `DENOM_133` Münsterites | 2.27 → 1.47 | **−0.80** | 1.67 | 26.7% → 3.3% |
| `DENOM_079` Renovationist Church (Living Church) | 2.93 → 2.17 | **−0.77** | 2.73 | 93.3% → 20.0% |
| `DENOM_078` Subbotniks | 2.27 → 1.54 | **−0.73** | 2.17 | 46.2% → 3.8% |
| `DENOM_111` Free Church of Scotland | 2.97 → 2.40 | −0.57 | 2.60 | 96.7% → 53.3% |
| `DENOM_194` New Church (Swedenborgianism) | 2.93 → 2.37 | −0.57 | 2.43 | 93.3% → 43.3% |

Some of these swings are very large for a change that is supposed to isolate certainty from evidence. They should be read as **candidates for human review**, especially where a denomination moves by a full point or flips its Certain share by 50+ points. The full table of all 230 is in `_generated_tables.md`.

## 4. What this means

1. **The decoupling works conceptually.** Evidence and certainty can now diverge in both directions, and inferred-only rows are no longer mechanically depressed on certainty. Reliability on the double-rated subset is good enough for a large-scale audit.
2. **Do not auto-apply.** The proposed labels are a new construct, not a normalization of the old labels: 42.9% of answered rows change, and several denominations move by ≥1 mean point. Applying them wholesale would inject one-rater judgement and large batch effects directly into production data.
3. **Recommended next steps:**
   - Human-adjudicate the 29 largest down-shifts and 74 largest up-shifts, plus the 30 double-rated set where r1/r2 κ is low; the pilot rubric may need wording calibration on “Certain” for inferred/low-evidence stances.
   - Remediate evidence quality where it is weakest: 1,107 grade 0–1 items (16.0%), 246 `no_usable_source`, 165 `citation_mismatch`, 39 `recorded_class_questionable`, and the 24 weak silence justifications.
   - Review the **537** proposed high-certainty/weak-evidence rows and the **878** old `Certain` rows with evidence <4, prioritised by how directly the cited text supports the answer.
   - Only after adjudication: update authoring UI/working rules as needed, then treat any certainty migration as a separately approved change with a rerun of the data evaluator and source exports.
4. **Keep the two fields independent in the schema.** The review supports treating `certainty` as the tradition's firmness and evidence quality/provenance as a separate judgement; it also shows why provenance must remain visible in the UI rather than folded into certainty.

## Artifacts

This report and the two canonical rubrics are live in `docs/audits/`. Every other
artifact listed here is preserved byte-for-byte in
[`docs/audits/audit-artifacts.tar.gz`](../audit-artifacts.tar.gz); extract it with
`tar -xzf docs/audits/audit-artifacts.tar.gz -C docs` (see
[docs/README.md](../../README.md#audit-artifacts)). Paths below are the paths
after extraction.

- `docs/audits/2026-12-24-certainty-review-full/review_summary.json` — structured metrics and full per-denomination stats.
- `docs/audits/2026-12-24-certainty-review-full/_generated_tables.md` — generated tables and 230-row breakdown.
- `docs/audits/2026-12-24-certainty-review-full/r2_selection.json` — deterministic double-rating selection.
- `docs/audits/2026-12-24-certainty-review-full/ratings_certainty.jsonl` and `ratings_evidence.jsonl` — all raw ratings and rationales, one record per line as `{"file":"ratings/<role>/<DENOM>__rN.json","rating":{…}}`; the `file` field preserves the original logical filename and `rating` is the unchanged rating object.
- [Certainty Reviewer rubric](../rubrics/RUBRIC_CERTAINTY.md) and [Evidence Assessor rubric](../rubrics/RUBRIC_EVIDENCE.md) — exact shared rubrics.
- `docs/audits/2026-12-24-certainty-review-full/final_labels_all230.csv` — applied quick-mode certainty labels for all 230 denominations (2,818 changed from old; 6,876 answered rows).
- `docs/audits/2026-12-24-certainty-review-full/final_summary_all230.json` — summary of the applied labels.
- `scripts/certainty_review_full_packets.py`, `scripts/certainty_review_full_select_double.py`, `scripts/certainty_review_full_analysis.py` — reproducible helpers.

The larger review packets are not retained in the audit package; regenerate them with `python3 scripts/certainty_review_full_packets.py`. The ratings, reports, final labels, and helper scripts are committed alongside this record.
