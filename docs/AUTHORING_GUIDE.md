# Authoring guide — one-pass policy, pilot report, and blind verification

This file consolidates the three authoring documents that were previously separate. Their full text is preserved below.

- [One-pass denomination authoring — policy and workflow](#onepass)
- [Authoring v2 pilot report](#pilot-report)
- [Blind verification workflow](#verifier)

---

<a id="onepass"></a>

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
  with the independent verifier (`plugins/theocompass-authoring/scripts/verifier-packet.mjs`) is still the
  recommended next step before applying.

## Checks

- `node --test test/onepass.test.mjs` → 6 pass.
- `node --test test/*.test.mjs` → 121 tests, 119 pass, 2 pre-existing failures
  tied to the untouched DENOM_001 CHR_19 quick row in the local corpus
  (`authoring_answer_text_length`, 19 words > 15 cap in DENOM_001's review).

## Next checks for the new workflow

1. **Independent inference audit (accuracy).** Run `plugins/theocompass-authoring/scripts/verifier-packet.mjs`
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
   everyone to the modal answer. `plugins/theocompass-authoring/scripts/eval-gold.mjs` / `eval-authoring.mjs`
   are the existing harnesses for gold-set and replay checks.
3. **Pipeline health.** Re-run the plugin tests, check the regenerated TSV and
   `precomputed/`/seed output (`tc_authoring_export` already silent-passed),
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

1. **Bounded pack researcher** — `plugins/theocompass-authoring/scripts/research-pack.mjs` builds a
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

---

<a id="pilot-report"></a>

# Authoring v2 — pilot report (quick scope, 2026-12-22)

Status: **pilot run on 5 denominations (quick scope) applied to local D1 on
2026-12-22**; exports regenerated. The changes are not committed yet. One wide
quick-scope pilot for the other 225 denominations has not been run.

## 1. Baseline recorded before v2 (from local authoring session logs)

| Metric | Baseline |
|---|---|
| Authoring sessions | 88 |
| Model steps | 7,038 (~80/session) |
| Output tokens | 7,111,981 (~80.8K/session) |
| Total tokens (input+cache+output) | 943,713,666 |
| Tool calls | 7,278 (bash 4,829) |
| `tc_authoring_*` calls | 724 |
| Review files / items | 63 / 1,175 |
| Cards (score 7–10) | 169 (14.4%) |
| Save checklists (avg ~33.9 KB) | 116 reviews; sparse-JSON bench says 77.2% smaller emitted payload |

Per completed review that averages ~112.9K output tokens and ~15.0M total tokens
(943.7M / 63 — includes non-review sessions, so an order-of-magnitude figure).

## 2. Scale of the remaining work (230 denominations)

- 230 denominations: 169 active, 61 inactive; 7,260 answer rows (6,806 on quick
  questions, 454 on non-quick); 30 quick / 60 standard / 125 deep questions.
- 230 quick-scope review targets ≈ 1,610 profile + 4 × 6,806 = **28,834 items**;
  all-scope ≈ 30,650 items.
- Only **32 answered rows** have any citation today (97 refs, all on DENOM_001);
  the save gate `authoring_answer_uncited` blocks every other denomination's
  checklist until its answers are cited. That gate is the immediate bottleneck.
- Linear extrapolation of the old per-review cost over 230 quick reviews would be
  ~26M output tokens and ~3.5B total tokens before retries — the reason v2 exists.

## 3. What v2 already changes (committed in 5b2a1c1, 663e6eb)

- Sparse checklist protocol (only cards + changed targets; unchanged material
  reconstructed server-side) — 77.2% smaller emitted payload in the bench.
- Real deterministic gates: certainty caps from source strength, answer/option
  consistency, split evidence, family outliers, contradictory duplicates.
- `source_refs.source_strength` (migration 0014) + admin UI badges/selects;
  `is_inferred` capped at Leaning.
- Bulk source-ref POST/DELETE endpoints; evidence packs start from official
  primary sources instead of ad-hoc searches.
- Explicit scope only: quick (30 Q) / standard (30 Q) / deep (65 Q = 125);
  asking when the user did not name one.
- Gold fixtures + accuracy scorer, blind verifier packet + scorer, pilot
  metrics window.

## 4. Blind verification of DENOM_001 (first real run, 27 cards)

| Run | Packet | Verdict | Agreement |
|---|---|---|---|
| v1 | evidence only on answer_text/option_ids items; certainty/tolerance had empty evidence and no cap | 13 implement, 14 not_implement | 48.1% |
| v2 | co-cited evidence + `certainty_cap` attached to certainty/tolerance items; cap-aware instructions | 25 implement, 2 not_implement | **92.6%** |

- v1 overrides were all calibration items: 11 certainty + 1 tolerance were
  rejected as "no evidence cited for the change". This exposed a packet defect,
  not a data defect: the verifier could not see the answer's sources (they sat on
  other items) nor the §3.3 cap. Fixed in `verifier-packet.mjs` (+ tests, docs):
  certainty/tolerance items now carry the answer's co-cited evidence (all review
  items, deduplicated) and `certainty_cap`; legacy citations get `strength` from
  local D1 by citation text. All 11 certainty caps resolved to `Pretty Sure`
  (because all 97 local refs still hold the migration default `secondary`).
- v2 overrides: the two CHR_19 items — `answer:CHR_19:answer_text` concatenates
  two opposite options and `answer:CHR_19:option_ids` selects A01 ("Never") +
  A03 (separation allowed). **Correction (2026-12-22):** a split whose options
  oppose each other is not automatically a bad answer. Under §3.2 several
  options, including opposite ones, are legitimate when the body genuinely
  teaches both views at once (e.g. different wings or rites) and the cited
  sources support the selection. The v2 verifier prompt wrongly told the
  verifier to reject every contradictory pair; it has been corrected. The
  CHR_19 selections therefore need an evidence-based judgment (does the SBC
  genuinely teach both at once, and is the joined `answer_text` clear), not
  automatic repair. The 92.6% agreement is measured against the recorded
  decisions, not a verdict on this question.
- Caveat: these verdicts are AI-agent verdicts from fresh sessions given only the
  packet; the user's required spot-checks are still pending, and override handling
  is manual (root reviewer reads each override).

## 5. Evidence packs — pilot cohort (quick scope, 30 questions each)

| ID | Denomination | Rows with ≥1 verified official source | Pure TODO | Main official sources |
|---|---|---|---|---|
| DENOM_001 | Apostolic Church (Early Church) | 30 | 0 | audited Scripture/patristic citations |
| DENOM_032 | Roman Catholic Church (Latin Rite) | 30 | 0 | CCC, Vatican II, Canon Law, Humani generis |
| DENOM_068 | Eastern Orthodox Church | 28 (+1 partial) | 2 | Nicene Creed, Dositheus, councils, 1848 encyclical, official church sites |
| DENOM_102 | LCMS | 29 | 1 (ESC_06) | Book of Concord, CTCR reports, synodical statements |
| DENOM_144 | SBC | 28 (+1 partial) | 2 | Baptist Faith & Message 2000, SBC resolutions |
| DENOM_153 | UMC | 29 | 1 (CHR_19) | Book of Discipline 2020/2024, umc.org belief pages, Wesley sermons |

### Cross-cutting findings from the packs (no answers were edited)

1. **Multi-option answer cells (splits) are common — review, don't assume a
   defect.** 702 rows across 130 denominations store more than one option id,
   and several packs pair opposite options (DENOM_144 SAL_06 and WOR_08,
   DENOM_032 WOR_08, DENOM_068 ETH_05, DENOM_153 WOR_08). A split may be fully
   valid when the body genuinely teaches both views at once (different wings
   or rites) and the cited evidence shows it; contradiction between the option
   texts alone is not a defect. Each flagged split needs that evidence check
   before gold sets are trusted.
2. **Certainty is often stronger than the official sources allow.** Examples:
   LCMS ETH_09 — proposed "both attraction and acts are inherently sinful"
   contradicts CTCR's "not inherently a willful sin"; UMC ETH_09 / WOR_20 /
   WOR_21 are marked Certain on contested or non-confessional points; Orthodox
   SAL_14 has no verified locus; SBC ESC_02 and SCR_07 are not official SBC
   teaching; Catholic CHR_19 "never separate" outruns CCC 817–818's nuance.
   All are exactly the kind of items the v2 cap rules + blind verifier target.
3. **Wording outruns sources even when a locus exists:** e.g. Catholic
   MET_03/SCR_02 (inerrancy gloss vs Dei Verbum 11), SAL_03 (Anselmian honor
   language vs CCC's broader Paschal account); LCMS SAC_02 "the moment the water
   is applied" vs Small Catechism "to all who believe"; UMC SAC_02 understating
   means-of-grace language.
4. **Several official pages could not be fetched (403/index-only);** each is
   flagged in the pack's §2/§4 as unverified rather than silently cited.
5. **Stored strengths remain `secondary` for all 97 refs** (migration default);
   the packs label official loci `primary` but nothing has been written back to
   D1. If reviewers rely on the cap rule, these strengths must be upgraded with
   a recorded basis.

## 6. Pilot run — DENOM_032, 068, 102, 144, 153 (quick scope: 30 questions, 120 targets each)

Method: one isolated worker session per denomination drafted a sparse checklist
from that denomination's evidence pack; a fresh-context blind verifier received
only the generated verifier packet and returned per-card verdicts; the lead
recorded the verdicts as decisions (auto-approving the listed rule-clean items),
explicitly rejected four listed items that were companions of a rejected card,
and applied everything through the admin API + export pipeline on local D1
(backup: `/tmp/theocompass-d1-pre-pilot.sqlite`).

| ID | Applied changes | Citations recorded | Cards | Verifier: implement / reject | Items implement / reject |
|---|---|---|---|---|---|
| DENOM_032 | 8 | 54 | 12 | 12 / 0 | 120 / 0 |
| DENOM_068 | 16 | 46 | 10 | 9 / 1 | 117 / 3 |
| DENOM_102 | 22 | 79 | 22 | 21 / 1 | 119 / 1 |
| DENOM_144 | 16 | 42 | 32 | 28 / 4 | 116 / 4 |
| DENOM_153 | 35 | 91 | 31 | 28 / 3 | 115 / 5 |
| **Total** | **97** | **312** | **107** | **98 / 9 (91.6 %)** | **587 / 13** |

- `source_refs` grew from 98 to 410 rows (14 inferred); every recorded source
  carries a strength. Resulting export: `data/TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv`.
- 600 items decided: 587 implement, 13 not_implement, 0 pending. All 107 cards
  were judged by the blind verifier; 9 (8.4 %) were rejected, so the stored data
  kept the original answer for those items.
- Card rejections (kept the original data):
  - 068 `ETH_05:option_ids` — no cited Orthodox source addresses evolution.
  - 102 `WOR_06:option_ids` — the cited Lutheran symbols do not discuss images.
  - 144 `ESC_02:option_ids` — the SBC denies an official end-times stance.
  - 144 `ETH_05:answer_text`, `ETH_05:option_ids` — sources affirm direct
    creation but never an old universe or progressive creation.
  - 144 `ETH_09:option_ids` — sources condemn acts/unions, not attraction itself.
  - 153 `CHR_19:option_ids` — A03 rested only on an unstated inference.
  - 153 `ESC_02:option_ids` — sources deny Rapture teaching and allow A03 and A04.
  - 153 `ETH_09:option_ids` — "Fully affirming" outruns the 2024 Discipline's
    permissive, conscience-protected settlement.
- Four listed items were explicitly rejected by the lead because they were
  companions of a rejected card and auto-approving them would have applied the
  same rejected narrowing through `answer_text` (which clears `option_ids` when
  set alone): 068 `ETH_05:answer_text`, `ETH_05:certainty`; 153
  `CHR_19:answer_text`, `ESC_02:answer_text`.
- Cost (from worker session logs; verifier-session cost not yet measured):
  the five drafter workers used 392 model steps, 472,888 output tokens and
  52.95M total tokens in sum — on average **78 steps, 94.6K output tokens and
  10.6M total tokens per denomination**. The lead session and the 5 blind
  verifiers are not in that figure (the `--since` window also counts the whole
  lead session, so it overstates pilot cost).
- **⚠ These pilot cost numbers are contaminated and do not measure steady-state
  drafting cost.** While the pilot ran, the harness process still held the
  previous build of the authoring plugin: `tc_authoring_checklist_save` rejected
  the new sparse `proposals` input ("items must not be empty"). Each drafter
  therefore had to read plugin/rules code, build and debug materialisation
  scripts in `/tmp`, and call the plugin through `/tmp/tc-drive.mjs` via bash.
  Of the five workers' 396 tool calls, 298 were bash commands and **210 of those
  (70 %) were tooling workarounds** (reading `plugins/theocompass-authoring`,
  `shared/rules`, `docs/DATA_AUTHORING_RULES.md`, `tc-drive`, or calling
  `tc_authoring_*` through bash); direct `tc_authoring_*` tool calls numbered
  only 4–8 per worker. Read-only evidence: session logs under
  `~/.dsh/sessions/--Users-orian-Projects-TheoCompass--/` (workers
  `3ac8d8ab`, `57d47652`, `76daaec9`, `83a9af10`, `c7a6b6c6`).
  The figures above are therefore an **upper bound of an incident-affected
  run**, not a cost measurement of the v2 workflow. A clean re-measurement needs
  a harness restart (to drop the cached plugin module) before drafting another
  batch.

## 7. Next steps (proposed)

1. User spot-checks the 9 blind-verifier rejections (and samples implement
   verdicts) — the pilot's accuracy evidence so far is the verifier agreement,
   not an external ground truth.
2. Restart the DSH process once so the harness loads the committed plugin build
   (its in-process module cache still serves the pre-v2 `index.js`), then
   re-measure the drafting cost on the same five packs to replace the
   incident-contaminated numbers above.
3. Extend in small batches (5–10 denominations), quick scope first, with
   the user naming quick/standard/deep each time; `standard` (30 Q) and `deep`
   (65 Q) scopes have no pilot yet.
4. Commit or revert the pilot export (`DENOM_032/068/102/144/153` changes in
   the export TSV) on the user's decision.

## 8. Commands used

- `node --test --test-reporter=tap test/*.test.mjs` → 112 tests, 110 pass, 2 fail
  (the 2 are the pre-existing CHR_19/15-word baseline failures on the applied
  corpus; +3 new tests this round: evidence-pack generator ×2, verifier cap ×1).
- `node plugins/theocompass-authoring/scripts/verifier-packet.mjs denomination-data:quick:DENOM_001 [--apply]`
- `python3` ledger lint: 6 packs × 30 rows, all rows 6 pipe-delimited columns,
  0 `**no citation**`; TODO rows: 032 0, 068 2 (+1 partial), 102 1, 144 2 (+1 partial), 153 1.
- Pilot: `tc_authoring_checklist_decide` per taskKey → `verifier-packet.mjs <taskKey> --apply /tmp/verdicts-<ID>.json`
  → `tc_authoring_apply_batch {batchId}` → masters:export 6.5s, build:precomputed 6.0s,
  generate:seed 0.6s; `sqlite3` verified 312 new `source_refs` rows (410 total) and
  that rejected rows kept their original values.

## 8. Cost round (2026-12-22, after the pilot commit)

### 8.1 Per-question evidence excerpts (implemented)

`plugins/theocompass-authoring/scripts/evidence-excerpts.mjs` splits a researched
pack into one compact file per question:

```
node plugins/theocompass-authoring/scripts/evidence-excerpts.mjs DENOM_068
# → .theocompass/authoring/evidence/DENOM_068/{CHR_01.md, …, _index.md, _sources.md, _shared-cautions.md}
```

Each excerpt carries only that question's ledger row, the §4 caution lines that
name it, and the §2 sources its evidence points at (acronyms like `CCC` / `LG`
and title words are matched; ambiguous words that appear in many source titles
are ignored). Sources that cannot be matched automatically fall back to
`_sources.md`, a compact list of every §2 source with URL and strength.
Cautions naming no question go to `_shared-cautions.md`. `_index.md` lists
bytes, caution count, matched sources, and a flag for rows whose ledger cell
says TODO/unverified. Nothing is decided by the script; cell text is verbatim
(with markdown `**`/backticks removed in titles and bullets).

| Pack | Pack bytes | Avg excerpt bytes | Min–Max | `_sources.md` | Excerpts with 0 auto-matched sources |
|---|---|---|---|---|---|
| DENOM_001 | 11,103 | 681 | 544–1,054 | 0 (2 prose entries, citations inline) | 0 |
| DENOM_032 | 27,072 | 1,450 | 858–2,460 | 2,946 | 0 |
| DENOM_068 | 25,943 | 1,848 | 741–3,496 | 1,782 | 0 |
| DENOM_102 | 30,919 | 1,361 | 649–3,173 | 3,067 | 5 (AC/FC abbreviations) |
| DENOM_144 | 29,308 | 1,283 | 634–2,629 | 1,971 | 14 (BF&M abbreviation) |
| DENOM_153 | 53,829 | 3,614 | 1,446–5,301 | 5,746 | 0 |

Reading one question's evidence therefore costs roughly 0.5–5 KB instead of
26–54 KB for the whole pack (plus ~2–6 KB one-time for `_sources.md` when a URL
is needed). Tests: `test/evidence-excerpt.test.mjs` (2 tests).

### 8.2 Card threshold — data says do not raise it

Across the 600 pilot items there were 107 changes (97 applied, 10 rejected by
the blind verifier) and 107 cards. Change items by drafter score: 1→2 (0
rejected), 5→37 (3 rejected), 6→6 (1 rejected), 7→48 (4 rejected), 8→13 (2
rejected), 9→1 (0 rejected). Simulation of the card gate (`score >= T`):

| Threshold | Cards | Change cards | Rejected change items still carded | Change items listed & auto-approved | Verifier-rejected changes that drop off the card list |
|---|---|---|---|---|---|
| ≥5 | 156 | 105 | 10 | 2 | 0 |
| ≥6 | 114 | 68 | 7 | 39 | 3 |
| ≥7 (current) | 107 | 62 | 6 | 45 | 4 (caught only by the lead's later overrides) |
| ≥8 | 15 | 14 | 2 | 93 | 8 |
| ≥9 | 1 | 1 | 0 | 106 | 10 |

**Raising the threshold to 8 would cut cards by 86 % (107→15) but would let 8 of
the 10 verifier-rejected changes through un-reviewed.** The threshold is an
accuracy gate, not a cost knob, so it stays at 7. If anything, moving it to 6
costs only 7 more cards across 600 items (+6.5 %) and puts the one rejected
score-6 change on the card list — a small accuracy gain, not a cost saving.

### 8.3 What is left for the next cost step

- Re-measure drafting cost cleanly after the DSH restart (§7 item 2), using the
  excerpt files (`_index.md` first) so workers open only the excerpts they need.
- The clean-run budget to beat: baseline §1 ~112.9K output / ~15.0M total per
  completed review; pilot-drafters (contaminated) 94.6K output / 10.6M total.

## 9. Clean re-measurement after the harness restart (2026-12-22)

After `cbb6b74` the harness was restarted, so the committed plugin build was
loaded. Same five packs, same quick scope, fresh context.

**Setup.** Local D1 was temporarily restored to the pre-pilot snapshot (98
`source_refs`), the five post-pilot review/brief files were parked, the
evidence excerpts were regenerated with the committed script, and the local
admin API was started. Five fresh drafter subagents (one per pack, no shared
context) were each given only their taskKey and the same instructions: call
`tc_authoring_context` once, read `_index.md` first and then only the
per-question excerpts needed, save once with sparse `proposals` via
`tc_authoring_checklist_save`; no `decide` / `apply` / `export`, no repo
edits, no scripts. Window 15:46:53Z–15:51:29Z (review files created 15:47:12Z).
Post-pilot D1/reviews/briefs were then restored (409 `denomination_answers`
refs; the five reviews are back to the applied pilot state).

| Pack | Steps (old → clean) | Output tokens (old → clean) | Total tokens (old → clean) |
|---|---|---|---|
| DENOM_032 | 81 → 15 | 94,567 → 37,895 | 10.93M → 1.77M |
| DENOM_068 | 103 → 26 | 87,203 → 41,656 | 14.26M → 3.10M |
| DENOM_102 | 62 → 33 | 73,211 → 52,387 | 7.75M → 4.21M |
| DENOM_144 | 66 → 21 | 88,407 → 37,523 | 8.69M → 2.36M |
| DENOM_153 | 80 → 42 | 129,500 → 65,329 | 11.32M → 5.72M |
| **Total (avg per pack)** | **392 → 137** (78.4 → 27.4) | **472,888 → 234,790** (94,578 → 46,958) | **52.95M → 17.17M** (10.59M → 3.43M) |

- Steps −65.1 % (2.86× fewer), output tokens −50.3 % (2.01× fewer), total
  tokens −67.6 % (3.08× fewer); tool calls 396 → 246 (−37.9 %); bash
  298 → 75 (−74.8 %).
- Against the §1 baseline (~112.9K output / ~15.0M total per completed
  review): output −58.4 % (2.4× fewer), total −77.1 % (4.4× fewer).
  **Not** the 100× target — a real but single-digit-factor gain.

**Was it clean?**

- All five reviews were saved natively with sparse `proposals`
  (32 / 45 / 51 / 46 / 44 proposals → 120 items each); no proposal-building
  scripts, no plugin-library drives via Node, no repo edits, no
  `decide` / `apply` / `export`. Four of nine save attempts were rejected by
  real rule validation and fixed in-conversation: DENOM_032 (2 answer_text
  word-length), DENOM_144 (2 word-length), DENOM_153 (8 word-length, then the
  technical term "penal substitution" on SAL_03); DENOM_068 and DENOM_102
  saved first try.
- Remaining non-model overhead: of 75 bash calls, 35 were workers reading the
  oversized brief (the ~69 KB JSON / spilled `tc_authoring_context` output),
  13 shell-read excerpt files, 14 read rules or rule source (13 of them by
  DENOM_153 after its save errors), 9 inspected data/docs, 4 misc. DENOM_032
  used no bash at all. Each worker made 34–37 `read` calls (index, excerpts,
  `_sources.md`).
- The clean drafts are **not** the pilot decisions and were not applied or
  blind-verified: they produced 85 changes / 101 cards (032: 4 / 15,
  068: 18 / 16, 102: 24 / 24, 144: 14 / 17, 153: 25 / 29) versus the pilot's
  97 changes / 107 cards (expected — drafted against the pre-pilot state).
  Archived under `/tmp/pilot-remeasure/fresh/` (outside the repo).

**Where the next cost win is.** The brief payload (~69 KB JSON per pack, one
spilled context result) and save-error retries dominate the remaining steps.
Slimming the `tc_authoring_context` output and surfacing the word/technical-term
rule failures before saving are the obvious next levers.

## 10. One-pass rework and never-neutral policy (2026-12-22)

Full details: [the one-pass authoring guide](./AUTHORING_GUIDE.md#onepass).

- Policy: docs/DATA_AUTHORING_RULES.md §3.2–3.3, brief.js `DENOMINATION_RULES`
  (digest `2026-12-22.4`) and evidence-pack gaps now forbid silence/midpoint
  as a fallback when evidence is missing; order is primary → solid secondary
  → inferred probable stance (`Leaning` + inferred citation stating the
  basis). Silence remains only a justified positive judgement.
- Workflow: `plugins/theocompass-authoring/scripts/onepass.mjs prompt|save` (single tool-less subagent, one
  JSON reply, deterministic validation + sparse proposals). Rework targets =
  lazy silences ∪ legacy dirty answered rows (overlong / concatenated /
  uncited); untouched answered rows keep their stored citations.
- Run on DENOM_002…010 quick by one child session: 170 rows reworked (all
  Leaning + inferred citation, 0 silences), then approved, applied and
  exported (all 9 reviews 120/120 applied; silences 201 → 34 in local D1).
  Child cost 758,924 total / 105,488 output / 4 steps for 9
  denominations → per denomination 84.3K total, 11.7K output, 0.44 steps:
  ≈41× fewer total tokens and ≈62× fewer steps than the clean pilot, ≈178×
  fewer total tokens than the §1 baseline. Not 100× vs the clean pilot —
  the harness per-turn prefix (~84–91K cached tokens) is now the binding floor.

---

<a id="verifier"></a>

# Blind verification workflow (authoring v2)

The drafter of a denomination review never verifies its own high-risk cards alone.
A **fresh-context verifier** receives only the blind packet and returns an
implement / not_implement verdict for every card.

## When to use

After a review's checklist is saved (with sparse proposals) and before applying it,
run the blind verification on the **cards** — items with attention score 7–10 or a
hard rule error. Deterministic-clean listed items are already covered by the rules
gate and are not sent.

## Steps

1. Build the packet from the saved review:

   ```sh
   node plugins/theocompass-authoring/scripts/verifier-packet.mjs \
     denomination-data:quick:DENOM_001
   ```

   Default output: `.theocompass/verifier/<taskKey with colons as underscores>.packet.json`.

2. Start a **fresh session** (no prior review context). Send it only the packet
   JSON. Do not send the review file, the drafter's rationale, attention scores,
   or this conversation. The packet already contains its own instructions.

3. Save the verifier's reply verbatim as a JSON file:

   ```json
   {"verdicts":[{"key":"q:CHR_19:certainty","verdict":"not_implement","reason":"one short sentence"}]}
   ```

   Every packet item must appear exactly once; the reply must be strict JSON
   (extract it from a fenced block if needed).

4. Score the verdicts against the recorded review decisions:

   ```sh
   node plugins/theocompass-authoring/scripts/verifier-packet.mjs \
     denomination-data:quick:DENOM_001 --apply /path/to/verdicts.json
   ```

   The report prints: items, missing/extra verdicts, agreed implement, agreed
   reject, overturned to reject, approved dissent, agreement rate, and every
   override with the verifier's reason. Exit code 1 when verdicts are missing or
   extra.

5. The root reviewer reads each override and decides. A `not_implement` verdict
   on an item the reviewer approved blocks the apply until resolved. Track the
   override rate across the pilot; a 0% override rate on known-bad fixtures means
   the verifier prompt or evidence is wrong.

## What the verifier sees (and does not)

The packet has `taskKey`, `phase`, `scope`, instructions, and `items`:

- `key`, `target`, `label`, `before`, `value`
- `evidence`: the cited sources (`title`, `url` or `inferred: true`, and the
  source `strength` when recorded). For `answer:*:certainty` and
  `answer:*:tolerance` items — which carry no citations of their own — the
  packet attaches the **answer's co-cited evidence** (union of the question's
  `answer_text` / `option_ids` sources, deduplicated). When item sources predate
  the strength column, the CLI completes `strength` from the local D1
  `source_refs` table by citation text.
- **No `certainty_cap` (removed 2026-12-24):** certainty and evidence strength
  are independent under §3.3. The verifier must not reject a certainty merely
  because its evidence is secondary or inferred, or require a stronger source
  class to justify `Certain`. It judges whether the stated certainty is
  reasonable for the stance and the attached evidence, and may flag
  inferred-only `Certain` as a concern rather than an automatic rejection.
  Certainty items still carry the answer's co-cited evidence as context, which
  is not a cap.
- Tolerance is not a citation claim; the verifier accepts the proposed
  tolerance unless it plainly contradicts the breadth/exclusivity of the
  selected answer and its evidence.
- for `answer:*` items: `question` — id, text, and options with their answer
  text and theological label, read from the cached brief (exact slice, falling
  back to the cached full-record brief)

Never present: `rationale`, `score`, `comment`, `decision`, `auto`, `appliedAt`,
attention reasons, or the drafter's conversation. `test/gold.test.mjs` asserts the
packet contains none of the stripped fields.

## Pilot protocol (agreed scope)

- Scope is explicit: `quick` (30 Q answers/stances), `standard` (30 extra), or
  `deep` (65 extra) — never all 125 questions at once. If the user does not name
  a scope for a review, ask; do not default to deep or all.
- Before the pilot: freeze the gold fixtures and record the baseline session
  metrics (`plugins/theocompass-authoring/scripts/authoring-metrics.mjs --json`).
- Historical pilot note: the cap described here was later removed (see above).
- First blind run on DENOM_001 (2026-12-22): the original packet had no basis
  for certainty/tolerance items, so the verifier rejected all 11 certainty
  items and the one tolerance item as unsourced (agreement 48.1%). The packet
  was then changed to attach the answer's co-evidence and `certainty_cap`; see
  the re-run numbers in the pilot report.
- During the pilot window: author only the named gold denominations via the v2
  plugin, then score with `plugins/theocompass-authoring/scripts/eval-gold.mjs --review <saved review>` and
  measure cost with `plugins/theocompass-authoring/scripts/authoring-metrics.mjs --since <pilot start ISO>`.
- Gate: the pilot must clear the agreed improvement bar (≥10× on cost or the
  measured target) before more automation is built; otherwise re-plan.

## Independent verifier: what "independent" means here

The verifier is a separate agent session started from the packet alone. It is not
an auto-review plugin running in the drafter's context and it does not see the
drafter's reasoning. Its verdicts are advisory evidence for the root reviewer's
decision, not an automatic apply.
