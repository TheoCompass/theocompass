# Authoring history — batches 9–13 (2026-12-22 to 2026-12-23)

This file consolidates the five batch reports that were previously separate files. Each report is preserved below in chronological order.

- [Batch 9 — 2026-12-22](#batch-9)
- [Batch 10 — 2026-12-22](#batch-10)
- [Batch 11 — 2026-12-22](#batch-11)
- [Batch 12 — 2026-12-23](#batch-12)
- [Batch 13 — 2026-12-23](#batch-13)

---

<a id="batch-9"></a>

# Authoring batch 9 — DENOM_002..010 (quick answers + metadata)

Date: 2026-12-22. Scope requested by the user: quick mode (30 questions) + metadata for nine
denominations (`DENOM_002` … `DENOM_010`), 18 reviews total.

## Result

| Phase | Entities | Items | Changes applied | Keeps applied | Citations written |
|---|---|---|---|---|---|
| metadata | 002–010 | 63 (7 each) | 34 | 29 | — |
| quick answers | 002–010 | 1,080 (120 each) | 709 | 360 | 596 answer refs |

All 18 reviews are fully decided and applied: **1,132 implement / 11 not_implement / 0 pending**.
Rejections came from the independent verifier and were upheld by the reviewer:

| Denom | Rejected keys | Effect |
|---|---|---|
| DENOM_002 | ESC_07:answer_text + option_ids; SAL_07:answer_text, certainty, tolerance, option_ids | both rows keep their original composite answers |
| DENOM_003 | SAL_08:answer_text, certainty, tolerance, option_ids; SAL_14:tolerance | rows keep original answers/labels |
| DENOM_005 (metadata) | founded_year `c. 70–135` | re-authored to `c. 70`, re-verified (3/3) |

Silence rows created by the drafters are first-class stances and carry sources on their answer
field, per the rule "a silence needs to be explained with sources". 167 new silence rows
(all `Not Sure` + `Discerning`): 002 8, 003 15, 004 30, 005 22, 006 16, 007 8, 008 17, 009 28,
010 23.

## Issues found and fixed during apply

1. `DENOM_003` quick blocked at preflight: `SAC_03` had `answer_text ""`, `option_ids []`,
   certainty `Not Sure` but tolerance left `Opposed`. Re-saved the full proposal set with
   `answer:SAC_03:tolerance = "Discerning"` (sparse save would have reverted the other
   proposals), decided, re-scored the packet (100 % agreement), applied (63 changes).
   Lesson for the drafter prompt: when converting a row to silence, propose BOTH labels.
2. `generate:seed` failed after the batch: `precomputed/denomination_mode_summary.csv` had
   empty axis averages for modes with no answered question (`axis_numeric` error). Patched
   `scripts/build_precomputed.js` to emit `N/A` (the validator's explicit non-numeric value;
   `clean_num` turns it into NULL in the seed). Re-ran export: masters, precomputed, seed all
   passed.

## Verification

- Local D1 after export: 230 denominations; `source_refs` 1,147 (200 inferred; strengths
  primary 713, secondary 212, strong_secondary 14, contested 8); `denomination_answers` 7,297;
  `denomination_selected_options` 7,096 → 201 silence rows. Rejected rows confirmed unchanged.
- `precomputed/denomination_mode_summary.csv`: 72 `N/A` cells; profiles load (e.g. DENOM_004
  quick has 12 null axis averages, tolerance 50, certainty 50).
- `seed.sql`: 7,297 answer rows and 7,096 selected-option rows, matching the DB.
- Plugin tests: 115 run, 113 pass (2 pre-existing CHR_19 word-count failures unrelated).

## Files

- Uncommitted: `plugins/theocompass-authoring/{README.md,index.js,lib/checklist.js,test/brief.test.mjs,test/plugin.test.mjs}`
  (metadata as a first-class scope), `scripts/build_precomputed.js` (N/A fix),
  `data/TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv` (9 rows changed).
- New evidence packs: `docs/evidence-packs/DENOM_002.md` … `DENOM_010.md`.
- Backup before the batch: `/tmp/theocompass-d1-pre-batch9.sqlite`.

---

<a id="batch-10"></a>

# Authoring batch 10 — DENOM_011–015 (structured one-pass verification)

Date: 2026-12-22. Scope: explicit quick scope for five denominations —
DENOM_011 Basilideans, DENOM_012 Valentinians, DENOM_013 Marcionites,
DENOM_014 Sethians, DENOM_015 Carpocratians (5 × 30 = 150 questions).

## Outcome

- Wrote structured evidence packs `docs/evidence-packs/DENOM_011.md` …
  `DENOM_015.md`: each has a primary-source catalogue (`## 2`) and a
  single-source-of-truth question ledger (`## 3`) with per-question sources
  or an explicit inference basis.
- Generated one structured prompt (`/tmp/prompt-next5-v2.txt`, 57,570 chars).
  One subagent read it and returned a compact JSON reply of 150 rows; no
  tool calls other than the prompt reads.
- `node plugins/theocompass-authoring/scripts/onepass.mjs save --ids
  DENOM_011,DENOM_012,DENOM_013,DENOM_014,DENOM_015 --scope quick --mode
  inferred --proposals /tmp/reply-v2.json --dry-run` validated all 150 rows.
- Saved 120 checklist items per denomination, decided all `implement`, and
  applied via `tc_authoring_apply_batch` (5/5 ok, 600 items), regenerating the
  masters TSV, precomputed profiles and SQL seed. After discovering that
  previously-applied `keep` items did not re-run their citation plan, the
  sparse-save `appliedAt` bug for changed `sources` was fixed, all items were
  reset through pending → implement, and the batch was re-applied so every
  citation row matched the newest pack exactly.

## Live-data verification (local D1, 30 quick rows per denomination)

| Denom | Rows | Sourced rows | Inferred rows | Citation refs |
|---|---:|---:|---:|---:|
| DENOM_011 | 30 | 22 | 8 | 32 |
| DENOM_012 | 30 | 24 | 6 | 43 |
| DENOM_013 | 30 | 27 | 3 | 33 |
| DENOM_014 | 30 | 25 | 5 | 47 |
| DENOM_015 | 30 | 25 | 5 | 35 |

Total source_refs in local D1: 1,340. All 150 rows have an option, certainty and
tolerance; 0 silences; inferred rows are Leaning or Pretty Sure only (never
Certain), carry `source_strength='inferred'` and a verbatim basis; sourced rows
never carry inferred provenance; all sourced Certain rows carry primary
evidence. No row mixes inferred and sourced provenance. Multi-source rows exist
only where the pack's ledger cites several sources for that question — e.g.
DENOM_011 ESC_07 and SCR_01, DENOM_012 SAL_03, DENOM_013 GOD_01, DENOM_014
CHR_01, DENOM_015 ESC_06 — and each of their refs is primary.

## Certainty distribution

- DENOM_011: Leaning 13, Pretty Sure 17.
- DENOM_012: Pretty Sure 23, Leaning 7.
- DENOM_013: Pretty Sure 25, Leaning 4, Certain 1.
- DENOM_014: Pretty Sure 25, Leaning 5.
- DENOM_015: Leaning 23, Pretty Sure 5, Certain 2.

## Efficiency (subagent session log only)

| Metric | onepass-v2 (5 denoms) | per denomination |
|---|---:|---:|
| Model steps | 3 | 0.6 |
| Tool calls | 2 (prompt reads) | — |
| Input tokens | 22,219 | 4,444 |
| Cache-read tokens | 278,656 | 55,731 |
| Output tokens | 65,723 | 13,145 |
| Total tokens | 366,598 | 73,320 |
| Wall time | 246.3 s | 49.3 s |

Comparisons:

- vs the v1 DENOM_001 baseline (~15.0M total / ~112.9K output per denom):
  **≈205× fewer total tokens**, ≈8.6× fewer output tokens.
- vs the clean pilot v2 (3.43M total / 46,958 output per denom): **≈46.8×
  fewer total tokens**, ≈3.6× fewer output tokens.
- The 100× target vs the clean pilot is not reached; the ≈84–91K harness prefix
  per model step and reasoning-heavy output are the floor. `docs/AUTHORING_GUIDE.md`
  records the same honest limit.

## Checks

- `node --test plugins/theocompass-authoring/test/*.test.mjs` → 126 tests,
  124 pass, 2 fail (pre-existing applied-corpus rule violations on legacy rows,
  unrelated to this batch).
- `tc_authoring_apply_batch` → 5/5 ok; exports `masters:export`,
  `build:precomputed`, `generate:seed` all ok; modified
  `data/TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv`.
- SQL verification against local D1 for all 150 quick rows as tabled above.
- Visual rendering of the tradition page was not browser-verified in this
  batch (no browser request); citation display was verified by source
  inspection/tests in the prior revision.

---

<a id="batch-11"></a>

# Authoring batch 11 — DENOM_016–031 (metadata + quick answers)

Date: 2026-12-22. Scope requested by the user: batch review of metadata and
quick-mode answers for 16 denominations — `DENOM_016` Encratites … `DENOM_031`
Imperial Nicene Church. 32 reviews in total: 16 metadata (7 items each = 112
items) and 16 quick-answer reviews (30 questions × 4 fields = 120 items each
= 1,920 items).

## Outcome

| Phase | Entities | Items | Changes applied | Keeps applied | Citations written |
|---|---|---:|---:|---:|---:|
| metadata | 016–031 | 112 (7 each) | 40 | 72 | 11 |
| quick answers | 016–031 | 1,920 (120 each) | 946 | 974 | 538 |

All 32 reviews are fully decided and applied: **1,920 implement for the quick
reviews (120/120 per denomination) and 7/7 implement for every metadata
review**; 0 not_implement, 0 pending. Local D1 after export: 230
denominations, 7,310 `denomination_answers`, 1,895 `source_refs` (1,297
non-inferred, 598 inferred).

## Method

- Four parallel research workers each wrote four evidence packs in
  `docs/evidence-packs/` (016–019, 020–023, 024–027, 028–031) with a §2
  source catalogue and a §3 quick question ledger (or an explicit inference
  basis), 30 rows per pack.
- `pack-to-reply.mjs` converted each pack to structured proposals; every
  group passed `node plugins/theocompass-authoring/scripts/onepass.mjs save
  --ids … --scope quick --mode full --proposals … --dry-run` (exit 0) before
  the real save. Checklists were decided `implement`, applied serially with
  `tc_authoring_apply` (metadata first, then quick), and
  `tc_authoring_export` regenerated the masters TSV, precomputed profiles and
  SQL seed (all three steps exit 0).

## Metadata edits applied

- All 16: `est_members_global` `0` → `null`; `founded_year` canonicalised
  (016 c. 170, 017 c. 156, 018 c. 150, 019 c. 170, 020 c. 190, 021 c. 215,
  022 c. 251, 023 c. 260, 024 c. 240, 025 c. 306, 026 c. 311, 027 c. 318,
  028 c. 300–400, 029 c. 325, 030 c. 350–400, 031 325).
- Family changed on 4: 017 (Apostolic & Early Christianity → Early Schisms &
  Strict Observance), 021, 023, 027 (Early Schisms & Strict Observance →
  Early Nontrinitarians & Adoptionists).
- Description rewritten on 4: 026 Donatists, 028 Borborites, 030 Messalians
  (dropping technical vocabulary the authoring rule flags in
  self-descriptions) and 031 Imperial Nicene Church; wording is in each
  pack's §1.
- 11 metadata source refs recorded (017, 019, 021, 023, 027, 028, 030, 031).

## Live-data verification (local D1, quick scope)

| Denom | Rows | Sourced rows | Inferred rows | Citation refs | Certainty | Tolerance |
|---|---:|---:|---:|---:|---|---|
| DENOM_016 | 30 | 6 | 24 | 34 | Leaning 24, Pretty Sure 4, Certain 2 | Discerning 18, Opposed 12 |
| DENOM_017 | 30 | 9 | 21 | 40 | Leaning 21, Pretty Sure 5, Certain 4 | Discerning 17, Opposed 13 |
| DENOM_018 | 30 | 9 | 21 | 32 | Leaning 21, Pretty Sure 9 | Discerning 27, Charitable 1, Opposed 2 |
| DENOM_019 | 30 | 4 | 26 | 32 | Leaning 26, Pretty Sure 4 | Discerning 24, Opposed 6 |
| DENOM_020 | 30 | 3 | 27 | 33 | Leaning 19, Not Sure 8, Pretty Sure 2, Certain 1 | Discerning 25, Charitable 2, Opposed 3 |
| DENOM_021 | 30 | 3 | 27 | 32 | Not Sure 15, Leaning 12, Pretty Sure 2, Certain 1 | Discerning 15, Opposed 12, Charitable 3 |
| DENOM_022 | 30 | 3 | 27 | 30 | Leaning 17, Not Sure 11, Pretty Sure 2 | Discerning 21, Charitable 5, Opposed 4 |
| DENOM_023 | 30 | 3 | 27 | 31 | Leaning 23, Not Sure 4, Pretty Sure 3 | Discerning 25, Charitable 2, Opposed 3 |
| DENOM_024 | 30 | 15 | 15 | 32 | Pretty Sure 17, Leaning 13 | Discerning 18, Opposed 11, Salvation issue 1 |
| DENOM_025 | 30 | 7 | 23 | 32 | Pretty Sure 6, Leaning 24 | Opposed 16, Discerning 12, Salvation issue 2 |
| DENOM_026 | 30 | 10 | 20 | 38 | Pretty Sure 9, Leaning 20, Certain 1 | Opposed 17, Discerning 10, Charitable 1, Salvation issue 2 |
| DENOM_027 | 30 | 6 | 24 | 34 | Pretty Sure 5, Leaning 24, Certain 1 | Discerning 20, Opposed 9, Charitable 1 |
| DENOM_028 | 30 | 9 | 21 | 32 | Leaning 20, Pretty Sure 9, Certain 1 | Opposed 21, Discerning 5, Extremely Accepting 3, Salvation issue 1 |
| DENOM_029 | 30 | 6 | 24 | 32 | Leaning 21, Pretty Sure 9 | Opposed 16, Discerning 13, Salvation issue 1 |
| DENOM_030 | 30 | 12 | 18 | 39 | Leaning 19, Pretty Sure 10, Certain 1 | Opposed 16, Discerning 12, Extremely Accepting 2 |
| DENOM_031 | 30 | 7 | 23 | 35 | Certain 5, Pretty Sure 7, Leaning 18 | Discerning 15, Opposed 10, Salvation issue 4, Charitable 1 |

Totals: **480 quick rows** (30 per denomination), **112 sourced stance rows**
and **368 inferred stance rows**, **0 justified silences**. Non-inferred refs:
primary 117, secondary 52, contested 1; inferred refs 368, all
`is_inferred = 1` with `source_strength = 'inferred'`. Every quick row has an
option, answer text, certainty and tolerance. Inferred-only rows are Leaning,
Not Sure or Pretty Sure (never Certain). All 17 Certain rows carry primary
evidence. No row mixes inferred and sourced provenance; no quick row lacks a
ref. Each denomination still carries its two legacy non-quick answers
(`CHR_13`, `GOD_04`) untouched — they are outside quick scope.

## Issues found and fixed during the batch

1. Three metadata descriptions (026, 028, 030) used technical terms the
   authoring rule flags and were rewritten; 031's description was also
   rewritten. All 4 then saved without rule errors and were applied.
2. Worker-b rewrote the §1 identity cards of 020–023 from the stale
   `theocompass-api/seed.sql` (pre-export) and reverted 021/023 families and
   dates. All 16 cards were re-synced from the live local D1 after the
   metadata apply; verify the card against D1, not against seed.sql, if a
   pack is regenerated.
3. First dry-run on DENOM_024 failed because `GOD_01` was Certain with only a
   secondary source; the worker lowered it to Pretty Sure.
4. DENOM_031's pack note read "Inferred rows (20 of 30)"; corrected to 23 of 30.
5. `onepass.mjs save` reports advisory warning counts (2–4 per denomination)
   that are not stored in the review file; no save was blocked by them.

## Risk and limits

- **Inference-heavy — expected for these denominations.** 368/480 quick rows
  (76.7 %) are inferred — no direct source for that specific stance; the
  stored ref carries only a verbatim basis. The four packs 020–023 are 27/30
  inferred each; 019 is 26/30. Certainty is capped accordingly (Leaning /
  Not Sure / Pretty Sure). For ancient, thinly documented groups such as
  these, the surviving testimony rarely speaks to a modern diagnostic
  question; most stances can only be reasoned from related evidence, so this
  inference share is expected rather than a defect. The inferred label and
  capped certainty are the intended way to carry that evidential gap.
- **Hostile or late sources.** For 016–030 most witnesses are heresiologists
  (Epiphanius, Hippolytus, Eusebius, Alexander, Athanasius, Augustine,
  Optatus); several were consulted through summaries or translations. 031
  relies on councils and imperial laws (Edict of Thessalonica catalogued as
  S4, not cited on rows). 016's dualism and 025's split cause are contested.
- Worker-b's 4 packs each sourced only 3 rows; the rest are labelled
  inferences with Charitable/Discerning tolerance and many Not Sure ratings.
- The root review read packs 016, 021, 027, 031 in full and validated the
  rest via the deterministic parsers and DB checks; the remaining packs were
  not line-audited, and validation was not repeated against full original
  texts.

## Files changed

- New: `docs/evidence-packs/DENOM_016.md` … `docs/evidence-packs/DENOM_031.md`
  (16 packs), `docs/AUTHORING_HISTORY.md#batch-11`.
- Modified: `docs/evidence-packs/README.md`, and the tracked export
  `data/TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv`
  (16 denomination rows changed).
- Regenerated but gitignored: `precomputed/`, `theocompass-api/seed.sql`.

---

<a id="batch-12"></a>

# Authoring batch 12 — DENOM_001–004 (metadata + quick answers)

Date: 2026-12-23. Scope requested by the user: batch review of metadata and
quick-mode answers for four early-Christianity denominations — `DENOM_001`
The Apostolic Church (Early Church), `DENOM_002` Pauline Communities,
`DENOM_003` Johannine Community, `DENOM_004` Nazarenes.

## Outcome

| Denom | Quick rows | Content rows reviewed | Value edits | Source edits | Final refs |
|---|---:|---:|---:|---:|---:|
| DENOM_001 | 30 | 9 | 5 certainty, 3 tolerance, 1 option/text | — | 87 |
| DENOM_002 | 30 | 4 | 2 tolerance | 2 rows (4 recorded, 2 removed) | 129 |
| DENOM_003 | 30 | 4 | — | 4 rows (7 recorded, 11 removed) | 131 |
| DENOM_004 | 30 | 1 | 1 option/text | — | 84 |
| **Total** | **120** | **18** | **14 items** | **6 rows** | **431** |

All four quick reviews are fully decided and applied: **120/120 implement
and applied per denomination** (0 pending, 0 not_implement). The metadata
reviews are also complete: `DENOM_002`–`004` keep their original applied
metadata reviews (7/7 each), and `DENOM_001`'s seven profile fields were
reviewed, approved and applied as `denomination-data:metadata:DENOM_001`
(7/7, all keeps — no metadata value needed changing). Every one of the 431
quick citations now carries a 15–25-word description.

## Method

- Upgraded `docs/evidence-packs/DENOM_001.md` through `DENOM_004.md` from the old prose ledger to
  the structured §2 catalogue / §3 ledger format generated from local D1,
  then added S93 (`2 Thessalonians 1:9`, NRSVUE) to the 002 catalogue.
- Generated a 120-row prompt, reviewed all four packs, and produced
  `/tmp/review-reply-001-004.json`; 18 rows raised content or provenance
  flags after deterministic validation. The reply was normalised to catalogue
  source IDs and re-checked: `review-batch.mjs check` exit 0
  (120 rows, 102 pass, 18 flagged: F 1, S 1, C 5, I 5, R 6).
- Wrote descriptions for the 102 passing rows first through
  `review-batch.mjs apply` (378 refs updated, 18 content rows skipped).
- Saved sparse proposals for all 18 flagged rows plus citation-only proposals
  for the untouched answered rows; approved 120/120 quick items per
  denomination and applied via `tc_authoring_apply_batch` (dry-run first).
- Wrote the remaining 53 citation descriptions for the 18 content rows after
  apply, then refreshed exports with `tc_authoring_export`.

## Content edits applied

- **DENOM_001** — 9 rows: `SAL_03`/`WOR_20`/`ETH_05` tolerance Charitable →
  Discerning; `SAL_14`/`CHR_10`/`WOR_06`/`WOR_08`/`ETH_09` certainty Certain →
  Pretty Sure (all citations are secondary; the audit left no primary source);
  `CHR_19` option `CHR_19_A03`, dropping the contradictory second option —
  answer "When a church officially teaches or tolerates significant doctrinal
  error".
- **DENOM_002** — `SAL_06`/`CHR_19` tolerance → Discerning; `SAL_07` inferred
  basis replaced by primary `Romans 4:1-5` + `Romans 3:28`; `ESC_07` inferred
  basis replaced by primary `2 Thessalonians 1:9` + `1 Corinthians 6:9-11`.
- **DENOM_003** — provenance refinements only: `SCR_02` → `1 John 1:1-3`,
  `John 20:30-31`, `John 10:35` + inference; `SAL_08` → `John 3:3-8`,
  `John 6:53-58`, `1 John 3:23-24`, `1 John 5:12`; `ETH_05` → `John 1:1-3`
  + inference; `ETH_09` → inference only (the cited love commandments do not
  address sexual ethics).
- **DENOM_004** — `WOR_20` option → `WOR_20_A04`: "Mother of God, later had
  other children, not prayed to" (they affirm the virgin birth, so the former
  A06 wording was wrong).

## Live-data verification (local D1, quick scope)

| Denom | Sourced | Mixed | Inferred only | Refs (real / inferred) | Certainty | Tolerance |
|---|---:|---:|---:|---|---|---|
| DENOM_001 | 30 | 0 | 0 | 87 / 0 | Pretty Sure 25, Leaning 5 | Discerning 24, Opposed 6 |
| DENOM_002 | 22 | 8 | 0 | 121 / 8 | Leaning 27, Pretty Sure 2, Certain 1 | Discerning 18, Opposed 11, Salvation issue 1 |
| DENOM_003 | 15 | 14 | 1 | 116 / 15 | Leaning 24, Pretty Sure 3, Certain 1, Not Sure 2 | Discerning 15, Opposed 13, Salvation issue 2 |
| DENOM_004 | 0 | 30 | 0 | 54 / 30 | Leaning 23, Not Sure 5, Pretty Sure 2 | Discerning 10, Opposed 10, Salvation issue 10 |

Totals: **120 quick rows, 431 citation refs** (378 real: 288 primary,
90 secondary; 53 inferred), 0 missing descriptions, 0 missing refs. Final
certainty: Pretty Sure 32, Leaning 79, Certain 2, Not Sure 7; tolerance:
Discerning 67, Opposed 40, Salvation issue 13. The two Certain rows
(002 `ESC_07`, 003 `SAL_08`) now have primary evidence. The two legacy
non-quick answers per denomination (`CHR_13`, `GOD_04`) were untouched.

`tc_authoring_export` ran masters export, precomputed build and SQL seed
generation (all exit 0); only the masters TSV shows a Git diff. Validation:
`validate_theocompass_csv` PASS (230 data rows, 107 columns; 32 question
columns). A scripted post-apply comparison of all 120 rows against the
validated report passed for answer text, selected options, certainty,
tolerance, source identities and descriptions.

## Notes and limits

- `DENOM_001`'s old combined 127-item quick review list was replaced by the
  batch tool's 120 quick targets during sparse save; the seven metadata items
  were restored as a separate applied metadata review rather than left out of
  the audit trail.
- `DENOM_001` remains secondary-evidenced on all 87 citations; its answers are
  capped at Pretty Sure accordingly.
- `DENOM_002`–`004` have mixed provenance on 52 rows (real sources plus an
  inferred basis); `DENOM_003` `ETH_09` is inference-only and is labelled as
  such. The structured pack format has no mixed-row cell, so those rows carry
  their real sources in the ledger and retain the inference note in live data.
- `git diff --check` reports CRLF carriage returns on the regenerated TSV's
  changed lines and blank-line-at-EOF in three generated evidence packs; the
  TSV's CRLF convention matches the exporter and validation passed.

---

<a id="batch-13"></a>

# Authoring batch 13 — DENOM_001–040 (metadata + quick-mode answers)

Date: 2026-12-23. Scope requested by the user: batch review of denomination
metadata and quick-mode answers for `DENOM_001`–`DENOM_040` (40
denominations, 30 quick questions each = 1,200 target answer rows).

## Outcome

Every generated quick review prompt for `DENOM_001`–`040` has a validated
reply and report under `.theocompass/reviews/prompts/batch13/`
(`report-quick-01.json` … `report-quick-14.json`) and has been applied to
local D1. **1,187 answer rows exist and were reviewed; 13 target rows are
absent from storage** (see Notes). All 14 batch reports applied with
`ok: true`; the metadata reviews for `DENOM_034`–`040` were also applied
(all 49 fields decided: 16 value changes, 33 keeps).

| Denom | Rows | Flagged | Value edits | Final refs (inferred) |
|---|---:|---:|---:|---:|
| DENOM_001 | 30 | 0 | 0 | 87 (0) |
| DENOM_002 | 30 | 3 | 1 | 130 (7) |
| DENOM_003 | 30 | 1 | 0 | 130 (14) |
| DENOM_004 | 30 | 0 | 0 | 84 (30) |
| DENOM_005 | 30 | 0 | 0 | 44 (22) |
| DENOM_006 | 29 | 1 | 1 | 38 (16) |
| DENOM_007 | 30 | 12 | 9 | 50 (6) |
| DENOM_008 | 25 | 9 | 2 | 48 (10) |
| DENOM_009 | 30 | 0 | 0 | 55 (28) |
| DENOM_010 | 23 | 0 | 0 | 23 (23) |
| DENOM_011 | 30 | 2 | 2 | 32 (8) |
| DENOM_012 | 30 | 2 | 1 | 42 (7) |
| DENOM_013 | 30 | 0 | 0 | 33 (3) |
| DENOM_014 | 30 | 1 | 0 | 47 (4) |
| DENOM_015 | 30 | 2 | 2 | 35 (5) |
| DENOM_016 | 30 | 2 | 2 | 34 (24) |
| DENOM_017 | 30 | 1 | 1 | 40 (21) |
| DENOM_018 | 30 | 3 | 2 | 32 (22) |
| DENOM_019 | 30 | 4 | 4 | 32 (26) |
| DENOM_020 | 30 | 6 | 3 | 33 (27) |
| DENOM_021 | 30 | 7 | 5 | 32 (27) |
| DENOM_022 | 30 | 0 | 0 | 30 (27) |
| DENOM_023 | 30 | 0 | 0 | 31 (27) |
| DENOM_024 | 30 | 5 | 4 | 32 (14) |
| DENOM_025 | 30 | 1 | 1 | 32 (23) |
| DENOM_026 | 30 | 2 | 1 | 38 (20) |
| DENOM_027 | 30 | 3 | 2 | 34 (24) |
| DENOM_028 | 30 | 1 | 0 | 32 (21) |
| DENOM_029 | 30 | 3 | 3 | 32 (25) |
| DENOM_030 | 30 | 0 | 0 | 39 (18) |
| DENOM_031 | 30 | 4 | 3 | 35 (23) |
| DENOM_032 | 30 | 2 | 2 | 54 (0) |
| DENOM_033 | 30 | 4 | 4 | 30 (23) |
| DENOM_034 | 30 | 30 | 8 | 48 (0) |
| DENOM_035 | 30 | 30 | 9 | 64 (0) |
| DENOM_036 | 30 | 30 | 8 | 48 (0) |
| DENOM_037 | 30 | 30 | 4 | 40 (0) |
| DENOM_038 | 30 | 30 | 8 | 33 (0) |
| DENOM_039 | 30 | 30 | 7 | 33 (0) |
| DENOM_040 | 30 | 30 | 8 | 46 (0) |
| **Total** | **1,187** | **291** | **107** | **1,812 (575)** |

Flag occurrences across the 291 flagged rows: F 46, S 10, C 43, I 41,
R 245, Z 0; 896 rows passed with no flag. "Value edits" counts rows whose
options, certainty or tolerance changed.

Final live-data distribution for the reviewed rows:

- Certainty: Certain 228, Pretty Sure 309, Leaning 566, Not Sure 84.
- Tolerance: Charitable 15, Discerning 647, Extremely Accepting 6, Opposed
  451, Salvation issue 68.
- Source strength: primary 1,053, secondary 171, strong_secondary 8,
  contested 5, inferred 575. All 1,812 quick-scope references have a
  description (0 missing); inferred-only rows are labelled as such in the
  ledger.

## Method

- Generated 14 quick-review prompt/reply batches from local D1 (three
  denominations per prompt; `DENOM_040` alone in batch 14). Each reply was
  checked with `validateReviewReply` through
  `plugins/theocompass-authoring/scripts/review-batch.mjs` and converted to
  a `report-quick-NN.json`; reports were dry-run and applied through
  `review-batch.mjs apply`, which patches answer options, certainty,
  tolerance, and inserts/updates/deletes `source_refs` deterministically.
- Because 13 stored rows are absent, the lead used a thin validation wrapper
  (`/tmp/checkquick.mjs`) that removes missing answers from the expected set
  and report, then revalidated each partial report. No answer was invented
  for a missing row.
- `DENOM_005` `ESC_07`: the reviewer changed the current annihilation-leaning
  answer to eternal conscious punishment on the ground that Ebionites used
  Matthew. The lead judged that inference weaker than the pack's explicit
  "Jewish framework, no Greek immortal soul" reasoning, reverted the row to
  evidence-only inference (flags cleared) and revalidated before apply.
- Metadata review JSONs for `DENOM_034`–`040` live in
  `.theocompass/authoring/denomination-data_metadata_DENOM_NNN.json` and were
  applied with `applyReview(cwd, "denomination-data:metadata:DENOM_NNN",
  { pluginConfig: {} })`. Each reviews all 7 metadata fields and marks 7
  decisions.

## Metadata changes applied (DENOM_034–040)

| Denom | Changed fields | New value summary |
|---|---|---|
| DENOM_034 Syro-Malabar Church | `founded_year`, `description` | `52; 1599`; St Thomas Christians in India, full communion with Rome, East Syriac Rite with Malabar/Indian traditions |
| DENOM_035 Ukrainian Greek Catholic Church | `founded_year`, `description` | `1596`; Union of Brest, Orthodox bishops accepting papal primacy while keeping Byzantine Rite and married clergy |
| DENOM_036 Chaldean Catholic Church | `founded_year`, `description` | `1552`; Church of the East root, 1552 communion with Rome, East Syriac Rite and own patriarchate |
| DENOM_037 Melkite Greek Catholic Church | `founded_year`, `description` | `1724`; Byzantine Rite Middle Eastern church formed when Cyril VI affirmed communion with Rome, Arab heritage |
| DENOM_038 Benedictines (Order) | `founded_year`, `region_origin`, `description` | `529`; `Subiaco / Monte Cassino`; independent abbey communities following the Rule of St Benedict, prayer/work/hospitality |
| DENOM_039 Carthusians (Order) | `founded_year`, `description`, `est_members_global` | `1084`; hermits within community, silence/solitude/fasting; membership `400 → 350` (published 2024: 321; 2022: 351) |
| DENOM_040 Cistercians / Trappists (Order) | `founded_year`, `description` | `1098`; Cistercian reform of Benedictine life at Cîteaux, manual labour/poverty/simplicity; Trappists a later strict branch |

Unchanged fields (name, family, and where applicable region, membership,
description) were reviewed and kept. All 16 changes above are applied in
local D1 and regenerated in the masters TSV.

## Content edits applied (highlights)

- **Early Christianity (001–004):** `002` `SAL_08` corrected to faith,
  repentance and water baptism; `003` `SCR_02` provenance tightened.
- **Groups under review (005–033):** 55 rows value-edited. Main themes:
  lowering over-certain `Certain` flags to `Pretty Sure` where only one
  clause is explicit; correcting `Charitable`/`Opposed` tolerances to
  `Discerning`; fixing options contradicted by the group's own sources.
  Examples: `007` `ETH_01` → natural law; `008` `CHR_09` → line from the
  apostles; `015`/`016` `GOD_01` corrections; `017`–`019` `SAL_03`/`SAC_03`/
  `ESC_06`/`ESC_07`; `019`–`021` `SCR_01`/`SCR_07`/`SCR_09`; `024` `WOR_20`,
  `ETH_01`, `ETH_05`, `ETH_09` regularized; `025`–`027` `SAL_03` →
  victory over death and healing of nature; `027` `WOR_20` → Mary Theotokos
  without other children; `033` `SAL_03` → restoration of God's honor,
  `CHR_01` → visible global institution, `ETH_01` → natural moral order.
- **Eastern Catholics (034–037) and orders (038–040):** all 210 rows were
  inferred-only (`no-source`) before this batch, so all 210 raised `R` and
  received primary/official citations (312 new refs). Value edits (52 rows):
  `ESC_02` A03 → A02 (Church endures the final trial; CCC 675–677),
  `WOR_08` A02 → A04 (charisms active with order), `WOR_05` strict-reverence
  emphasis trimmed of tangible-manifestation option, `WOR_06` images/statues
  reconciled with practice, `SAL_03` → victory/deification for the Eastern
  Catholic churches, `ETH_05` theory (guided evolution / Genesis framework)
  lowered to `Pretty Sure` + `Discerning`, `SCR_02` certainty lowered,
  `MET_04` incompatible "unmediated union" dropped for 038/040 and replaced
  with sacramental/liturgical life for 039 and for 038 the A07 option removed;
  `037` `CHR_19` → "Never; dividing Christ's church is always a grave sin"
  with `Opposed` tolerance and `WOR_08`/`ESC_02` corrected.
- Source-provenance fixes (R-only rows) replaced weak/inferred citations with
  the pack's primary sources (Catechism, council documents, Rule of St
  Benedict, Carthusian/Cistercian constitutions and official liturgical
  pages) and wrote 15–25 word descriptions for every new ref.

## Evidence packs

- New structured packs researched for `DENOM_034`–`040`
  (`docs/evidence-packs/DENOM_034.md` … `DENOM_040.md`), each parsed with
  `parseEvidencePack` (0 errors): 30 quick ledger rows apiece and 10–16
  catalogue sources. `DENOM_034`–`037` rely on official Eastern Catholic /
  Holy See material; `038`–`040` on the orders' own rules, constitutions,
  statistics and official sites.
- Legacy packs `005`–`010` and `032` were re-catalogued during the batch into
  the §2 catalogue / §3 ledger shape so source-ID prompts could be generated.
  Their original research notes remain in §4; §3 rows point to those notes
  (`—` + placeholder inference), so those seven packs are not
  evidence-complete for their rows.
- `docs/evidence-packs/README.md` updated: 44 denominations now have packs
  (`DENOM_001`–`040` plus pilot packs `068`, `102`, `144`, `153`); 190 remain.

## Notes and limits

- **13 missing quick answers** in local D1: `DENOM_006` `SAL_06`;
  `DENOM_008` `SAL_06`, `WOR_20`, `WOR_21`, `ETH_06`, `ETH_09`;
  `DENOM_010` `SAL_06`, `WOR_20`, `WOR_21`, `ESC_02`, `ESC_07`, `ETH_05`,
  `ETH_06`. They are authoring gaps; reviewers were told not to invent rows
  and reports carry 89/85/83 rows respectively for those triplets.
- `DENOM_009` has zero flags: its 30 rows were already sourced and its
  prompt reply changed no values; the report still records source-ref
  description status.
- Date-sensitive membership estimates: `034` Syro-Malabar (stored 4.3M;
  Vatican News says "almost five million"), `035` UGCC (stored 4.5M; church
  site says "more than 5.5 million"), `036` Chaldean (~0.65M Annuarium
  Statisticum), `037` Melkite (~1.5–1.6M). `039` was reduced from 400 to 350
  using published cartusian statistics; `040` stored 4,500 vs OCSO 2,851 at
  end-2024 plus OCist "barely more than 3000" combined, and the stored name
  conflates OCist and OCSO. `038` 20,000 is consistent with published
  figures. All are documented in each pack's §4.
- `034`–`037` carry the stored family `Roman Catholicism (Latin Core)` as a
  schema convention for Eastern Catholics in full communion; family was not
  changed by this review.
- The structured pack format has no mixed-row cell: rows with both real
  sources and an inference basis keep their real sources and carry the
  inference note in live data. `DENOM_034`–`040` rows are now all
  evidence-sourced (0 inferred); the 575 inferred refs elsewhere were not
  touched by this batch.

## Verification and export

- `review-batch.mjs check` / wrapper: all 14 reply files valid; final
  reports total 1,187 rows. Applied reports 01–14 each returned `ok: true`,
  0 skipped; metadata reviews for 034–040 returned `ok: true`.
- Live D1 counts after apply: 1,187 quick answers for `DENOM_001`–`040`;
  1,812 quick `source_refs` (1,053 primary / 171 secondary /
  8 strong_secondary / 5 contested / 575 inferred), 0 missing descriptions;
  metadata fields for 034–040 read back as tabulated above.
- `runExportPipeline(workspace, {local:true})`: ok — `scripts/export_masters.py
  --local` exit 0 (6.8 s), `node scripts/build_precomputed.js` exit 0 (6.4 s),
  `scripts/generate_sql_seed.py` exit 0 (0.6 s). Only the Denominations &
  Doctrines masters TSV changed in Git (30 lines changed).
- `validate_theocompass_csv` on `data/TheoCompass (v2.0) - Denominations &
  Doctrines_EXPORT.tsv`: PASS (230 data rows, 107 columns, 32 question
  columns; references QUESTION_MASTER, scoring matrix and FAMILIES all
  consistent).
- `npm run data:export-check`: exit 0, all masters CSV/TSV round-trip ok
  (including the regenerated Denominations export).
- `npm run data:check` with the bundled Python: exit 0 — seed `--check-only`,
  9 branch cases / 11,340 live axis cells, invalid-cell gate byte-identity,
  migrations tracked, roadmap idempotency all pass. (First run with system
  `python3` exited 1 at `import pandas`; rerun with the bundled interpreter
  used by the pipeline.)
- `parseEvidencePack` over all 40 packs `DENOM_001`–`040`: 40 parsed, 0
  errors.
- Not run: browser/UI checks (data-only change), `git commit` (not
  authorized).

## Follow-up — 13 absent rows filled (2026-12-23)

After the authoring rules were widened to allow editing absent rows, the 13
missing quick answers were filled from the evidence packs in a follow-up
review report (`/tmp/report13.json`, validated for `DENOM_006`, `DENOM_008`
and `DENOM_010`). Three rows received a new answer, certainty and tolerance;
19 answer source refs were inserted (8 primary, 4 secondary, 7 inferred).
The follow-up report was applied with `ok: true`.

- `DENOM_006`: `SAL_06` — Leaning / Discerning, A05.
- `DENOM_008`: `SAL_06` (L/D, A05), `WOR_20` (L/D, A07), `WOR_21` (L/D,
  A04), `ETH_06` (L/D, A01), `ETH_09` (L/D, A03).
- `DENOM_010`: `SAL_06` (N/D, A05), `WOR_20` (N/D, A06), `WOR_21` (N/D,
  A04), `ESC_02` (N/D, A02), `ESC_07` (N/D, A01), `ETH_05` (N/D, A01),
  `ETH_06` (N/D, A01).

Live D1 now has 1,200 quick answers for `DENOM_001`–`040` (0 absent) and
1,831 quick answer `source_refs` (1,061 primary / 175 secondary /
8 strong_secondary / 5 contested / 582 inferred). The Denominations &
Doctrines master TSV was re-exported; exactly those 13 answer cells changed
from blank to populated. `npm run data:check` passed with the project
virtualenv.

## Follow-up — review tooling (2026-12-23)

`review-batch.mjs` now requires a fifth `audit` element on every reply row
(`dispositions` for every option plus `basis` authority notes for every
selected option). `held` and `permitted` are treated the same way for `opts`;
`tolerated`, `excluded` and `not_plausible` are not selected. The prompt
includes same-family/rite split precedents, and `quick-audit` exposes
`weak_evidence` and `sibling_split` worklists. Reports and replies from the
original 14 batches above keep their historical four-element format.

---
