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
