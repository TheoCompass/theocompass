# One-pass denomination authoring (policy + workflow, 2026-12-22)

## What this fixes

1. **Never neutral by default.** An unanswered row must not fall back to
   silence/midpoint 50. The policy and rule digest now say: primary source →
   solid secondary source → infer the most probable stance from the
   denomination's context (certainty at most `Leaning`, inferred citation whose
   title states the basis). Silence is a positive judgement (question does not
   apply, or the tradition rejects its premise) and still needs an explanation.
   Changed: `docs/DATA_AUTHORING_RULES.md` §3.2–3.3,
   `plugins/theocompass-authoring/lib/brief.js` (`DENOMINATION_RULES`,
   `BRIEF_DIGEST_VERSION` → `2026-12-22.4`),
   `plugins/theocompass-authoring/scripts/evidence-pack.mjs` (gap guidance).
2. **Token cost.** One tool-less subagent reply per batch instead of
   context-brief + excerpt reads + tool retries per denomination.

## Usage

```bash
cd plugins/theocompass-authoring
node scripts/onepass.mjs prompt --ids DENOM_004,DENOM_009 --scope quick --out /tmp/prompt-A.txt
# give /tmp/prompt-A.txt to ONE subagent; it must not call tools and replies with one JSON object
node scripts/onepass.mjs save --ids DENOM_004,DENOM_009 --scope quick --proposals /tmp/reply-A.json [--dry-run]
```

- `prompt` packs one shared question bank + per-denomination context from the
  evidence pack and the question ledger (shared per batch, not repeated per
  denomination). `--mode rework` (default) targets lazy silences (no selected
  option, citation only "No attestation…") **and** legacy dirty answered rows
  in scope (answer over 15 words, option concatenation, or no citation on the
  answer); `--mode full` targets every in-scope question for a fresh review.
- `save` validates the reply deterministically (every target exactly once, real
  option ids, max 15-word answer text, Leaning cap on inferred answers, silence
  pairs only with a rationale/basis) and converts it into the same sparse
  proposals `tc_authoring_checklist_save` uses: answer text (picked from the
  question's own options), option ids, certainty, tolerance, plus inferred
  basis as citation. Existing citations on untouched answered rows are carried
  as evidence-only proposals; a real silence row is never turned into an answer.
- `save` writes `.theocompass/onepass/reply-<ids>.json` and does **not**
  decide/apply. Reviews stay `pending` for the user to approve in the UI (or
  via `tc_authoring_checklist_decide` + serial `tc_authoring_apply`).
- Review caveat: re-saving a checklist can keep a stale `not_implement`
  decision from an earlier review on a row whose proposal changed (seen on
  DENOM_002 ESC_07 answer/options, DENOM_002 SAL_07 tolerance, DENOM_003
  SAL_08 tolerance). After saving a rework, check the saved items and reset such
  keys with `tc_authoring_checklist_decide` → `"pending"` before applying.

## Measured result — DENOM_002…DENOM_010 quick (2026-12-22)

One subagent (`onepass-a`, session `c4142254-4795-4b01-a3f0-a37ae76f8d33`)
drafted all nine denominations in one message with no tool calls except a
single adaptive read of its prompt file. Rows: 170 reworked (10+16+30+22+16+8+
17+28+23) — all `Leaning`, all with an inferred citation, 0 silences
(tolerance Discerning 165 / Opposed 5). Saved as pending checklist items in
`.theocompass/authoring/denomination-data_quick_DENOM_00*.json` (the 3 legacy
double-answer rows needed a follow-up message and are saved too). **Not
applied to D1 yet** — that is the user's decision.

| Metric (per denomination) | v1 baseline (§1) | clean pilot v2 (3.43M) | one-pass (9 denoms in one child session) |
|---|---|---|---|
| Total tokens | ~15.0M | 3.43M | **84.3K** (758,924 / 9) |
| Output tokens | ~112.9K | 46,958 | **11.7K** (105,488 / 9) |
| Model steps | — | 27.4 | **0.44** (4 / 9) |

- vs clean pilot: ≈41× fewer total tokens, ≈4.0× fewer output tokens,
  ≈62× fewer model steps.
- vs §1 baseline: ≈178× fewer total tokens, ≈9.6× fewer output tokens.
- Child-session detail: input 41,468 · cache read 611,968 · output 105,488 ·
  total 758,924.
- Honest limit: the 100× total-token goal is **not** reached against the clean
  pilot. The floor is the harness prefix (~84–91K cached tokens per model
  turn; 4 turns = 759K). Further order-of-magnitude cuts need harness-level
  changes (smaller tool/system schema, fewer turns per batch, or a model route
  without this prefix), not more authoring scripts.
- Accuracy: every reworked row is an inference at `Leaning` from contextual
  evidence (family, founding setting, authorities, practices). It removes the
  silence/neutral bias, but it is not "100× accuracy" and has not been
  blind-verified; the review cards remain the quality gate, and spot-checking
  with the independent verifier (`scripts/verifier-packet.mjs`) is still the
  recommended next step before applying.

## Checks

- `node --test test/onepass.test.mjs` → 6 pass.
- `node --test test/*.test.mjs` → 121 tests, 119 pass, 2 pre-existing failures
  tied to the untouched DENOM_001 CHR_19 quick row in the local corpus
  (`authoring_answer_text_length`, 19 words > 15 cap in DENOM_001's review).
