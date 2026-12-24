# One-pass denomination authoring (policy + workflow, 2026-12-22)

> **Policy update (2026-12-24): certainty and evidence strength are independent.**
> Certainty no longer has a source-class cap. An inferred stance may be `Certain`
> when the contextual case is that strong, and a primary source does not force
> `Certain`. `source_strength` remains recorded per citation and is shown
> separately. `Certain` with inferred-only evidence is a non-blocking review
> warning, never an error. The cap references in dated sections below describe
> the earlier policy and are retained as historical records. See
> `docs/DATA_AUTHORING_RULES.md` §3.3.

## What this fixes

1. **Never neutral by default.** An unanswered row must not fall back to
   silence/midpoint 50. The policy and rule digest now say: primary source →
   solid secondary source → infer the most probable stance from the
   denomination's context (certainty rated from how strongly that context
   supports the inference, inferred citation whose title states the basis).
   Silence is a positive judgement (question does not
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
  option ids, max 15-word answer text, Pretty Sure cap on inferred answers (N/L/P allowed), silence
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
(tolerance Discerning 165 / Opposed 5). The 3 legacy double-answer rows were
replaced too (DENOM_002 ESC_07, SAL_07; DENOM_003 SAL_08).

**Approved and applied (2026-12-22).** All pending items were set to
`implement` via `tc_authoring_checklist_decide`, applied serially with
`tc_authoring_apply` (all 9 `ok: true`, 10/16/30/22/16/8/17/28/23 citations
recorded), then `tc_authoring_export` refreshed the masters TSV. Every one of
the 9 quick reviews is now 120/120 items `implement` + applied.
Local D1 before → after: silences 201 → 34, selected-option rows 7,096 → 7,263,
answer source refs 1,147 → 1,317, inferred refs 200 → 370. All quick rows of
the 9 denominations are answered (0 silences remain there). Backup:
`/tmp/theocompass-d1-pre-onepass-apply.sqlite`.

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

## Next checks for the new workflow

1. **Independent inference audit (accuracy).** Run `scripts/verifier-packet.mjs`
   on a stratified sample of the 170 inferred rows (e.g. 10 per denomination,
   or 30–50 rows spread across families) in a fresh context with the
   verifier prompt only — it must not see our chosen option or rationale. Ask:
   would a careful historian of this tradition pick the same option from the
   bank? Report agreement rate + disagreement list; target ≥80% agreement.
2. **Bias / collapse check (bias).** Compare the 9 quick profiles before and
   after (backup vs current): distance from family centroid, dispersion of
   certainty, option concentration per question (how often the modal option is
   chosen), and how the 167 former midpoint-50 (silence) rows moved. This shows
   whether removing silence improved differentiation rather than collapsing
   everyone to the modal answer. `scripts/eval-gold.mjs` / `eval-authoring.mjs`
   are the existing harnesses for gold-set and replay checks.
3. **Pipeline health.** Re-run the plugin tests, check the regenerated TSV and
   `data/precomputed`/seed output (`tc_authoring_export` already silent-passed),
   and optionally start the local admin UI to confirm the 9 reviews show as
   applied. Known pre-existing failure: DENOM_001 quick `CHR_19` is 19 words
   (cap 15) and was not touched by this change.
4. **Roll out gradually.** Repeat one-pass on the next 9–10 denominations, run
   the independent audit again, and only then scale to all 230.


## Revision 2026-12-22: inference explanation & certainty

Four inference problems reported and fixed in code (rework of the 9 denominations
follows below):

1. The inferred citation text was a short basis (or worse, stale) and did not
   explain why. The `basis` field is now a specific 10–25 word, full-sentence
   explanation: which concrete belief, practice, authority or rejection of this
   body yields which stance on *this* question. It is shown verbatim when the
   citation's "Inferred" entry is expanded. The one-pass validator rejects
   short (<10 words), long (>25 words) and generic
   wording ("no attestation", "silence inferred", "inferred from context").
2. "silence inferred" was stale citation text left on rows that had been lazy
   silences before the one-pass rework. Inference and silence are now kept
   distinct everywhere (rules, digest, prompts, evidence pack); reworked rows
   get their old inferred citations replaced by the explanation.
3. `SourceAnchor` used to clip citation text to 44 characters even in the
   expanded `<details>` list. Citations now render in full, wrapped.
4. `certaintyCapFor` now caps an inferred basis at `Pretty Sure` (not
   `Leaning`). Inferred answers may be `Not Sure`, `Leaning` or `Pretty Sure`
   depending on how strongly the context supports the inference; `Certain` is
   still rejected without a written primary/strong_secondary source. The
   one-pass prompt/validator and docs follow the same rule.

### Rework result (2026-12-22, DENOM_002–DENOM_010 quick)

- Regenerated inference rework for all 170 unattested quick rows across the 9
  denominations: 103 rows in batch A (DENOM_004, 005, 009, 010) and 67 in
  batch B (DENOM_002, 003, 006, 007, 008). Every row stayed an inferred stance
  (0 silences); each carries a concrete explanation of 22–39 words (median 30,
  0 shorter than 10 or generic).
- Removed 337 old inferred citations for those rows (170 terse one-pass bases
  plus 167 stale "No attestation … silence inferred" notes) and recorded 170
  new inferred explanation citations; all written primary/secondary citations
  were kept. Local `source_refs`: 1,150 total (947 written, 203 inferred; 170
  of the inferred refs are on the 9 reworked denominations).
- Certainty of the 257 quick rows in these denominations moved from Leaning
  236 / Certain 11 / Pretty Sure 9 / Not Sure 1 to Leaning 185 / Certain 11 /
  Pretty Sure 17 / Not Sure 44, reflecting per-row confidence in the inference.
- Reviews: 590 checklist items applied across the 9 denomination quick reviews
  (all 120 items per review implemented/applied); `tc_authoring_export`
  regenerated the TSV (precomputed JSON and seed.sql are gitignored).

### Not in this rework

Four earlier pilot denominations still carry 14 legacy quick inferred rows
written in the older "Inferred: …" style: DENOM_068 (2), DENOM_102 (1),
DENOM_144 (3), DENOM_153 (8). Their quick reviews also contain pre-existing
uncited-answer and answer-length rule violations on other rows that block the
sparse-save preflight, so they are left for a separate cleanup; all other
quick inferred rows on the 9 reworked denominations are covered above.

## Follow-up 2026-12-22: shorter explanations, independent importance, collapsed sources

Four follow-up issues reported and fixed:

1. **Inference explanations were too long.** The rule is now 10–25 words (was
   10–45) in the one-pass prompt, validator, authoring digest, data-authoring
   rules and evidence-pack prompt. All 184 inferred quick explanations were
   rewritten as concise complete sentences naming the concrete WHY: the 170
   rows on DENOM_002–DENOM_010 (now 21–25 words, median 25) and the 14 legacy
   rows on DENOM_068/102/144/153 (now 15–24 words, median 20.5). The legacy
   `"Inferred: …"` prefixes and trailing "no verified source" hedging were
   removed; the inferred chip already names the provenance. `validateReply`
   rejects explanations over 25 words.
2. **Inference does not set certainty or importance.** An inferred answer's
   certainty is rated on the strength of the contextual case (`Not Sure` to
   `Certain`, under the 2026-12-24 policy that removed source-class caps), and
   its tolerance — and therefore its public importance — ranges from
   `Extremely Accepting` (Non-Essential) through `Charitable` and `Discerning`
   to `Opposed` and `Salvation issue` (Core Dogma) according to the most
   probable stance. This is stated explicitly in the one-pass prompt, the
   authoring digest and the data-authoring rules; the validator accepts every
   certainty with every tolerance and a test exercises all 15 combinations.
   There was no code cap on inferred tolerance; the current 184 inferred quick
   rows already span all five tiers (Discerning 93, Opposed 63, Salvation issue
   21, Charitable 5, Extremely Accepting 2).
3. **Single sources were not collapsible.** `Citation` now renders a collapsed
   `<details>` summary (`1 source` / `N sources`) for every citation, including
   a single one; expanding prints the complete citation text. An inferred-only
   citation keeps its `Inferred` chip visible in the summary.
4. **Validation.** Plugin tests (`brief`, `onepass`) pass 14/14; frontend
   `tsc --noEmit` and ESLint on `_Citation.tsx` pass. Citations were updated
   through the local admin API (184 PATCHes, 0 failures); the export pipeline
   regenerated precomputed profiles and seed SQL without errors.


## Revision 2026-12-22: evidence-pack tables are the single source of truth

The one-pass workflow now reads the structured tables in each evidence pack
instead of a separate reply file:

- `## 2. Source catalogue` lists each primary source with its `id`, citation,
  URL, strength and what it is authoritative for (per-question strength
  overrides are supported in the ID column, e.g. `S3!secondary`).
- `## 3. Question ledger (quick scope)` has one row per question with
  `QID | Question | Certainty | Tolerance | Option(s) | Sources | Inference basis`.
  An inferred answer leaves `Sources` empty and gives a concrete `Inference basis`
  explaining WHY the stance is probable (10–25 words, never generic).
- If a primary source is available for a question the row MUST cite it and is
  `sourced` (no inference label). `inferred` is used only when no source
  attests the position and no real source id is allowed. `silence` is reserved
  for questions the denomination genuinely does not address (Not Sure /
  Discerning, or Certain / Opposed with primary evidence); it is not an
  inference and is never auto-labelled.
- `onepass.mjs save` builds proposals from these rows, enforces the pack as the
  source of truth (all rows loaded, bases valid, sourced rows cited, inferred
  rows uncited), and replaces the live citation set so old citations cannot
  linger. `execute.js` removes stale source references when an answer's cited
  set shrinks, including answered rows that previously carried inferred refs.

### Batch DENOM_011–DENOM_015 (structured packs, historical)

150 quick rows (5 × 30): 123 sourced (163 citations) and 27 inferred across 20
rows; 0 silences. After apply: source_refs total 1,340; per-denomination refs
32 / 43 / 33 / 47 / 35. All 150 rows have an option, certainty and tolerance;
inferred rows use Leaning or Pretty Sure only, never Certain; sourced Certain
rows carry primary evidence; no row mixes inferred and sourced provenance.

Also fixed during this batch: a sparse checklist re-save previously treated an
item as unchanged when only `sources` changed, retaining an old `appliedAt`
receipt and skipping the new citations; `sources` now participate in the
unchanged check and a regression test covers it.

Measured subagent cost for all five packs (one child session, 3 steps, two
prompt reads): 366,598 total tokens (22,219 input + 65,723 output + 278,656
cache read), 246.3 s, ≈73.3K total / 13.1K output per denomination. Against the
v1 ~15.0M baseline that is ≈205× fewer total tokens; against the clean pilot v2
(3.43M) ≈46.8× fewer total and ≈3.6× fewer output tokens. The 100× total goal
vs the clean pilot is still not reached: the harness prefix (≈84–91K per step)
and reasoning-heavy output dominate.

## Revision 2026-12-22: cheapest protocol (compact replies + bounded research)

Batch 11 (16 denominations, four researchers) cost 7.47M total tokens per
denomination all-in because each worker averaged 43.8 steps and ~139K tokens
per step (research + pack writing was 85% of worker time; cache reads were
~98% of all tokens). Two changes target the dominant costs without weakening
the pack-as-source-of-truth or validation:

1. **Bounded pack researcher** — `scripts/research-pack.mjs` builds a
   ≤5-step worker prompt: one `research` call per denomination (`depth: 2`) in
   the first step, all complete packs written in the next step, one validation
   run with `onepass.mjs prompt --mode full`, then DONE. No page-by-page
   `web_fetch` loops or repeated searches. One-denomination prompt is ~6.4K
   characters (~1.6K tokens). The researcher prompt requires real URLs from the
   research brief, 4–10 sources, and a specific 10–25 word inference basis for
   every unsourced row; `—` Sources always means inferred (not silence).
2. **Compact drafting** — `onepass.mjs prompt` drops repetitive prompt text
   (4-denomination prompt 60,412 → 43,379 chars, ~28% smaller) and the reply
   row is now `[QID, certainty, tolerance, [option ids], why]` (5 elements).
   The inferred basis is owned by the pack and filled in by `save`; sourced
   rows derive no basis. Legacy 6-element replies remain accepted. `save` also
   prints sourced / inferred / silence row counts.

### Pilot DENOM_033 (Maronite Church)

- Researcher session `099a0049-e264-4232-808f-3a8ed0702528`: 4 steps, 1
  `research` call, 1 `write`, 1 validation; 390,756 total tokens (14,217 input
  + 2,395 output + 374,144 cache read), ~15s between steps. Pack: 5 sources
  (2 primary, 3 secondary), 30 quick rows: 8 sourced (6 primary + 2 secondary
  citations) and 22 inferred with specific bases; 0 silences.
- Drafter session `b7026a1c-5cb2-4dd6-b857-9456f1097123`: 1 step, 0 tools;
  114,426 total tokens (13,064 input + 17,522 output + 83,840 cache read).
  Reply validated and saved; 120 checklist items approved; `apply` and
  `tc_authoring_export` succeeded (master export, precomputed, SQL seed).
- Subagent total: **505,182 tokens for one denomination** (4+1 = 5 steps).
  Against batch 11 all-in 7,472,957/denomination that is **14.8× fewer
  tokens**; against v1 ~15.0M it is **~29.7× fewer**; against clean pilot v2
  (3.43M) it is **~6.8× fewer**. It remains far from 100×; the drafter's single
  reasoning-heavy output (17.5K tokens) and the ~84–99K per-step cache prefix
  are the remaining floor. Root hand-off prompts (~8K output tokens) are not
  included in the 505,182 figure.

Local D1 verification: 30 quick rows — certainty Certain 6 / Pretty Sure 24;
tolerance Opposed 15 / Discerning 13 / Charitable 1 / Salvation issue 1;
8 sourced refs (6 primary, 2 secondary) and 22 inferred refs. The public-site
visual check was not run (no browser check requested).
