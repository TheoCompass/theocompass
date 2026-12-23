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

- Upgraded `docs/evidence-packs/DENOM_001`–`004` from the old prose ledger to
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
