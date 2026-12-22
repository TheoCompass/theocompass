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
