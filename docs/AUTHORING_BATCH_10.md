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
  per model step and reasoning-heavy output are the floor. `docs/AUTHORING_ONEPASS.md`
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
