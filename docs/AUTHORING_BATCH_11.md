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
  (16 packs), `docs/AUTHORING_BATCH_11.md`.
- Modified: `docs/evidence-packs/README.md`, and the tracked export
  `data/TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv`
  (16 denomination rows changed).
- Regenerated but gitignored: `precomputed/`, `theocompass-api/seed.sql`.
