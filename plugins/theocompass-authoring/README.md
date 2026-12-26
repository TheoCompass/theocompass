# theocompass-authoring

DeepSeek Harness host plugin for the TheoCompass data-authoring workflow.
It lets the agent generate or correct **one question or one denomination at a
time**, present every piece of data as a review checklist, and write to the
admin API only after the reviewer marks items **implement**. Review is
**exception-based**: deterministic-clean items are listed in one compact plain
list and auto-approved on submit; only judgment items (score 7–10) and items
with a hard rule error get a decision card. Workers get their whole brief from
`tc_authoring_context` in one call, and several approved reviews are applied
serially in one call that refreshes the repository exports once.

The rules the generated data must follow are in
[`docs/DATA_AUTHORING_RULES.md`](../../docs/DATA_AUTHORING_RULES.md).

## Workflow order (always)

| # | Prompt example | Phase | Task key example |
|---|----------------|-------|------------------|
| 1 | "review/generate `GOD_01` answers, descriptions and labels" | `question-content` | `question-content:GOD_01` |
| 2 | "review/generate `GOD_01` hidden dimension scoring" | `question-hidden` | `question-hidden:GOD_01` |
| 3 | "review/generate `DENOM_001` quick mode answers and stance" | `denomination-data` | `denomination-data:quick:DENOM_001` |

One question / one denomination per task. Do not move to phase 2 for a
question until phase 1 is settled. Several entities may be worked on in
parallel (see below), but each one keeps its own checklist and its own
review; entities are never merged into a single checklist.

### Review vs generate: derived from the data, never passed

The mode is a property of the stored record, not a tool argument. Every tool
and every worker keeps the same signature; `tc_authoring_context` reads the
record from the admin API, derives the mode, writes it into the review file
(`mode`), and returns it (`mode` plus a `Mode:` line in the summary). A later
worker resuming the same task key gets the same derived mode.

| Phase | `generate` when | `review` when |
|-------|-----------------|---------------|
| `question-content` | the question has no options yet | the question already has options |
| `question-hidden` | the question has options but no hidden-dimension scoring row and no real option scores | the hidden-dimension row and the full option scoring matrix exist |
| `denomination-data` | per question: no answer row yet and the question has at least 2 options (`generate` briefly — see below) | the answer row exists |

A `denomination-data` slice can contain both answered and unanswered
questions, so its slice mode is `generate` (none answered), `review` (all
answered) or `mixed`. Unanswered questions that have fewer than 2 options are
**not answerable yet**: they are excluded from the targets, listed in
`blocked_questions` (in the brief, the review file and the context reply) and
call `question-content` / `question-hidden` for them first. Partially scored
data (hidden row without full option scoring, or one option scored but not the
other) is neither clean review nor clean generation and is rejected with an
error naming the question.

What changes in **generate** mode:

- **Question content**: the brief carries the full denomination roster in
  `record.denominations` (all 230 rows, read from `/api/admin/denominations`
  in pages) and the digest adds the coverage rule: the generated options must
  cover the whole Christian landscape without **underfitting** (an option so
  broad it swallows distinct views) or **overfitting** (an option so specific
  it matches one body only). The options do not exist yet, so the worker
  declares them as consecutive placeholders `option:new1..newN:<field>` (all
  three fields `answer_text`, `description`, `theological_label` per option,
  at least 2, typically 4–12) alongside the mandatory `question:text`.
  Nothing is auto-kept (`question:text` is a `keep` only when the wording is
  unchanged) and every proposal must carry `value` and `rationale`; sources
  are recommended for the generated answers. On apply the placeholder ids map
  in order onto the ids the server assigns to the empty-id option entries in
  the PATCH body (the same PATCH also creates their zeroed scoring rows).
- **Hidden scoring**: all 12 axes must be proposed with `value:
  { hidden, scoring: [{ option_id, score }, ...] }` covering all 12 axes ×
  every option (`N/A` where the axis is dropped for every cell). Apply sends
  the normal scoring and hidden PATCHes.
- **Denomination data**: each unanswered answerable question becomes four
  generated pieces (`answer_text`, `option_ids` or `answer_text`, `certainty`,
  `tolerance`) with evidence sources; answered questions in the same slice are
  reviewed as usual. Apply writes the full `answers` array as before.
- **Auto-approval**: `question-content` and `question-hidden` generation never
  auto-approve deterministic-clean listed items — nothing is a plain list
  entry, every generated piece stays pending until the reviewer explicitly
  marks it **Implement** (a generation is not "existing data that already
  passes"). `denomination-data` generation keeps the review rule (clean listed
  items auto-approve when the overall note is empty). An explicitly decided
  item always keeps the reviewer's decision.
- **Citations for new options**: citations cannot be stored before the option
  exists. The apply sends the data PATCH first, reads the created option ids
  from the response, maps them in order to the placeholder targets, then
  writes the citations (`source_refs` with `table_name=answer_options`,
  `row_id=<real option id>`, `field_name=<field>`). `dryRun: true` reports how
  many citations would be recorded on the new options without sending
  anything. If the citation step fails after the data write, the error says
  the data were already written (re-running apply resumes the sources only).
- **After apply** the review's `mode` becomes `review` and the cached brief
  is dropped, so the next context call re-reads the now-existing data.

Parallel batches need no mode argument either: each entity's worker derives
its own mode from its record when calling `tc_authoring_context`; the batch
status board and `tc_authoring_batch_get` entries show the derived `mode`
(`review`, `generate` or `mixed`) next to each entity's status.

### Parallel batches

When the user asks far-reaching work (e.g. "review the hidden scoring for
GOD_01, GOD_02 and GOD_03"), batch **one stage** at a time with up to 12
entities:

1. `tc_authoring_batch_begin { phase, entities }` where `entities` is an array
   of ids (e.g. `["GOD_01","GOD_02"]`) or, for `denomination-data`, objects
   `{ id, scope }`. Rules enforced: same phase only; no duplicate task keys;
   slices of the same denomination must be disjoint; at most 12 entities; at
   most 12 reviews may await the reviewer's decision at a time (pending
   reviews outside the batch count). Existing reviews are resumed, never
   reset.
2. Spawn **one worker per entity**. Each worker gets ONLY its own `taskKey`
   (and scope), its own source rows and the pinned rules version — never a
   sibling's findings or generated values. For its entity the worker calls
   `tc_authoring_context { phase, id, scope? }` once: that creates or resumes
   the review and returns the in-scope current values, the exact target list,
   the item contract and a digest of the deterministic rules (cached per
   review until the digest changes; pass `refresh: true` to re-read the
   record). It replaces reading the rules document and querying the admin API
   by shell. The worker checks the actual numbers, saves a complete checklist
   (keep items included, `score` set honestly: 7–10 only for genuine judgment
   calls), and **never calls apply**. Report explicit worker state with
   `tc_authoring_batch_mark` (`running`, `failed` after retries exhausted, or
   `queued`); successful progress is derived from the review itself.
3. Render the merged review as pages:
   `node plugins/theocompass-authoring/scripts/render-batch.mjs <batchId>`
   prints the batch overview (entity, derived status, items, decided,
   applied); add `--page N` to print one review page spec. A page packs
   complete entity checklists (never split) under the dsh-ui node cap; each
   entity's field ids are prefixed `e<i>_` (e.g. `e0_d_axis_Theol_Cons_Lib`,
   `e0_c_axis_Theol_Cons_Lib`, `e0_review_note`) and the page has one submit
   action `save_batch_<sanitized batchId>`. Validate the page with
   `validate_dsh_ui` and emit it as a dsh-ui fence.
4. On the submit action, pass its `fields` object unchanged to
   `tc_authoring_batch_decide { batchId, fields }`: it routes each entity's
   fields to that entity's review file and stores decisions, comments and
   notes separately per entity. Blank decision fields are ignored; unknown
   ids or malformed values abort with nothing written. Listed
   deterministic-clean items have no controls and are automatically recorded
   as `implement` (`auto: true`) for every entity whose resulting overall
   note is empty, unless that item was explicitly decided in the submission;
   a non-empty overall note leaves that entity's listed items pending so the
   note can be handled. No separate skim-recording call is needed.
5. Apply is always serial and per entity. With `tc_authoring_apply_batch
   { taskKeys }` or `{ batchId }` one call walks the entities in order, runs
   the same guards as `tc_authoring_apply` on each (only approved, unapplied
   items; completeness; deterministic §4 preflight; admin API), reports a
   refused or failing entity and continues with the rest. After at least one
   successful write it runs the export pipeline **once**: masters export
   (`--local` D1 when the admin API base is loopback, remote D1 otherwise) →
   `build_precomputed` → SQL seed. `dryRun: true` plans only;
   `refreshExports: false` skips the pipeline. It never syncs or deploys
   remote D1/KV. A single review can still use `tc_authoring_apply`; refresh
   exports afterwards with `tc_authoring_export` (or apply it through
   `tc_authoring_apply_batch`).

Derived entity statuses shown by the batch view: `queued`, `running`,
`failed` (explicit), `needs_review` (all items pending), `partially_decided`,
`ready_to_apply` (all pending cleared, some approved),
`applied` (any item applied), `decided` (all decided, none approved). The
batch view is read-only: it records nothing until `tc_authoring_batch_decide`.

### Denomination slices (`scope`)

`denomination-data` takes a `scope` so one denomination can be reviewed in
slices. Pass it to `tc_authoring_begin`; the scope is part of the task key.

| `scope` | Covers | Example task key |
|---------|--------|------------------|
| `quick` | the 30 quick-mode questions: answers and stances only (`include_quick`) | `denomination-data:quick:DENOM_001` |
| `standard-extra` | the 30 questions standard adds beyond quick (`include_standard` minus `include_quick`) | `denomination-data:standard-extra:DENOM_001` |
| `deep-extra` | the 65 questions deep adds beyond standard (`include_deep` minus `include_standard` and `include_quick`) | `denomination-data:deep-extra:DENOM_001` |
| `all` | legacy reads only: profile + every answer row | `denomination-data:all:DENOM_001` |
| `metadata` | the 7 profile fields: name, family, founded year, region, description, members, active | `denomination-data:metadata:DENOM_001` |

The modes nest (`quick ⊆ standard ⊆ deep`), so the extra slices are the new
rows each mode adds. Older keys without a scope (`denomination-data:DENOM_001`)
still resolve to the `all` slice.

**New denomination reviews must name one slice explicitly** (`metadata`,
`quick`, `standard` = `standard-extra`, or `deep` = `deep-extra`); omitting
the scope or passing `all` is refused with a message asking the user which
slice to review. Never review all 125 questions at once. The profile
(`metadata`, 7 fields) is its own review; `quick`/`standard`/`deep` cover
answers and stances only.

### Sparse save (v2)

The model no longer authors unchanged rows. After `tc_authoring_context`,
`tc_authoring_checklist_save` accepts `proposals` instead of the complete
`items` list: `[{ target, value?, rationale?, sources?, score?, label? }]`
naming only targets that change or carry evidence. A proposal without `value`
keeps the current value and attaches evidence. The server expands proposals
against the cached brief into the complete checklist: changed targets become
`change` items (score 5 unless given), citation-only proposals become `keep`
with score 3, and every unmentioned target becomes an automatic keep
(`auto: true`, score 1, rationale "No change proposed; the current value is
kept."). Validation is stricter where it matters: a `change` needs a
rationale (≤ 50 words), unknown or duplicate targets are rejected, and
passing both `proposals` and `items` is refused. Sparse saves still produce
the same complete review file for the reviewer and the apply path.

### Evidence strength and certainty are independent (v2, revised 2026-12-24)

Each written citation carries a `source_strength` (`primary`,
`strong_secondary`, `secondary`, `contested`, or `inferred` for a flagged
inference). Written sources saved without a strength default to `secondary`;
an inferred basis is recorded as `inferred`. Certainty is **not** capped by
evidence strength: an inferred stance may be `Certain` when the contextual case
is that strong, and a primary source does not force `Certain`. Certainty is
judged independently as how firmly the denomination holds the stance, while
`source_strength` records how well it is attested and is shown separately (see
`docs/DATA_AUTHORING_RULES.md` §3.3). The old `authoring_certainty_cap` error
rule was removed. `authoring_certainty_inferred_attention` is a non-blocking
**warning** when an answer with only inferred citations states `Certain`, so
reviewers can check it; it never rejects a save. Legacy citations without a
recorded strength are not judged against certainty. Citations are written in
one bulk call (`POST /api/admin/source-refs/bulk`) per apply.

### Scoring accuracy bar (`question-hidden`)

Never mark a scoring item `keep` or accept a value merely because it sits in a
plausible or "decent" band. Answer-scoring lists are checked by ranking the
options: each option's score must match its stance toward the correct pole
(option list order is not axis order), and every gap between consecutive
positions must match the real step between those options. Hidden-dimension weights
are checked as actual numbers against their list's spread and distinct levels:
exact ties are allowed only when the options genuinely share a stance; all
options tied drops the axis (N/A); any other tie pattern keeps the axis, with
the hidden weight set to the single **base value judged once** from the
distinct values and spread that remain. There is no separate tie discount or
formula: ties lower the weight only through the fewer distinct levels and
reduced spread they leave. E.g. on 10 options two 2-way ties leave 8 distinct
levels, and the base judged from that reduced resolution is the final weight.
Every positive weight counts, including values below 50. The checklist
rationale (at most 50 words) must state those checks, list the tie groups and
why the remaining levels and spread justify the base. Full rule:
`docs/DATA_AUTHORING_RULES.md` §2.2–§2.4.

## Tools registered

| Tool | Purpose |
|------|---------|
| `tc_authoring_begin` | Start (or resume) the checklist for `{ phase, id, scope }`; `scope` is required for a new `denomination-data` review (one of `metadata`, `quick`, `standard`, `deep`). Never resets an existing review. |
| `tc_authoring_checklist_save` | Preferred: sparse `proposals` (`[{ target, value?, rationale?, sources?, score?, label? }]`) — the server expands unchanged targets into automatic keeps from the cached brief. Complete `items` is still accepted: `key`, `target`, `label`, `kind` (`change` \| `keep`), `score` (0–10 review-attention score, higher = closer read), `before`, `value`, `rationale` (≤ 50 words), `sources` (`{ title, url, strength }` or `{ title, inferred: true }`). New items start as `pending`; for an item whose target, before and value are unchanged, the reviewer's decision and comment are kept. A changed proposal resets its decision but keeps the comment. |
| `tc_authoring_checklist_get` | Read the current checklist and its decisions. |
| `tc_authoring_checklist_decide` | Record the reviewer's decisions and comments: `{ key: "implement" \| "not_implement" \| "pending" \| { decision?, comment? } }`, plus optional top-level `note` for the whole checklist. A comment alone leaves the decision unchanged. After applying the submitted decisions, pending listed items that are not carded and were not explicitly decided are auto-approved as `implement` (`auto: true`) unless the overall note is non-empty — except in `question-content` / `question-hidden` **generate** mode, where nothing is auto-approved (every generated item needs an explicit Implement); `denomination-data` generation keeps the review rule. |
| `tc_authoring_context` | One-call brief for one entity: creates/resumes its review, derives and stores its `mode` (review / generate / mixed) from the admin API record, then returns in-scope current values, the exact target list (or `generation_targets`), `mode`, `blocked_questions` and the deterministic rules digest (cached per review; `refresh: true` re-reads). For `question-content` generation it also returns the 230-denomination roster in `record.denominations`. |
| `tc_authoring_apply` | Send **only approved, unapplied** items of one review to the admin API. `dryRun: true` builds the request body without sending it. In generation mode it creates options (empty-id entries), scoring, hidden weights or answer rows, maps placeholder option ids onto the created real ids, and then records citations on those new rows. Does not run exports; follow with `tc_authoring_export` or use `tc_authoring_apply_batch`. |
| `tc_authoring_apply_batch` | Apply several approved reviews serially in one call: `{ taskKeys }` or `{ batchId }`, optional `dryRun`, `refreshExports`. Per-entity guards are the same as `tc_authoring_apply`; after at least one write the export pipeline runs once. |
| `tc_authoring_export` | Refresh repository exports (masters → precomputed → SQL seed) once; `--local` masters export for a loopback admin API base, remote D1 otherwise. Never deploys. |
| `tc_authoring_batch_begin` | Start/resume a parallel batch: `{ phase, entities }`, up to 12 same-stage entities, queue cap 12 awaiting reviews. Returns `batchId`, entries and page plan. |
| `tc_authoring_batch_mark` | Report a worker's explicit state for an entity: `queued` \| `running` \| `failed` (with `error`). |
| `tc_authoring_batch_get` | Read the batch status board (derived statuses, item counts, page plan). |
| `tc_authoring_batch_decide` | Record a submitted merged-review page: `{ batchId, fields }` routes each entity's prefixed fields to its own review and writes decisions, comments and notes separately per entity. For each entity whose resulting note is empty, its pending listed items not explicitly decided are auto-approved (`auto: true`); a non-empty note pauses that entity's auto-approval. |

### Target grammar

- Question content: `question:text` (the question wording) and `option:<OPTION_ID>:answer_text` | `:description` | `:theological_label`
- Question hidden scoring: `axis:<AxisKey>` (case-insensitive) — one item per
  axis (12 per question), value `{ hidden, scoring }`: the dimension weight
  (0–100 or `"N/A"` / `null`) together with the answer-scoring list
  (`[{ option_id, score }]` covering every option, 0–100 or `"N/A"`). The
  card shows the weight and that axis's answer-scoring table together; one
  Implement / Not implement decision covers the pair.
- Denomination: `denomination:<name|family|founded_year|region_origin|description|est_members_global|is_active>`
- Denomination answer: `answer:<QUESTION_ID>:answer_text` | `:certainty` | `:tolerance` | `:option_ids`

`est_members_global` is a single number (the admin API and `REAL` column do
not carry ranges). Certainty / tolerance values must be one of the admin
labels; `""` clears. `answer_text` and `option_ids` cannot both be given for
the same question in one apply unless the text equals what the selected
options resolve to.

## Review checklist

Each prompt is either **review** (check the existing data against the rules)
or **generate** (write the data freshly). Either way the checklist lists
**every piece of data in scope for the task** — nothing is omitted, and there
is no suggestion cap:

- **review**: pieces that already pass are listed too, as `keep` items
  (value = current value, short rationale, sources optional); pieces that
  should change are `change` items with current → proposed, rationale and
  sources.
- **generate**: every new piece is a `change` item with a freshly generated
  value, rationale and sources (only the existing question wording can be a
  `keep` when unchanged). Generated options use `option:new1..newN:<field>`
  placeholders (see "Review vs generate" above).

The checklist is a chat card rendered from the saved review JSON by
`scripts/render-checklist.mjs` (the pure builder is `lib/render.js`). Review
is **exception-based**. Only two kinds of item become cards with the target,
label, `before → value`, rationale, sources, the review-attention score and a
two-way control — `Implement` / `Not implement` — plus an optional comment
box:

- **judgment items** the worker scored 7–10 (read closely and decide); and
- **items a hard deterministic rule error targets** (severity `error` from
  `checkAuthoringItems` in `shared/rules/authoring.js`), whatever their score.

Every other item — score 0–6 items that pass the deterministic checks, items
that only draw a soft warning (e.g. preferred answer-text length, which is
reported to the worker on save), and unscored legacy items — is shown only as
one compact **plain list** with no Implement / Not implement control and no
comment box. On submit these listed items are recorded as `implement`
automatically (`auto: true`) unless the item was explicitly decided in that
submission or the reviewer's overall note for the checklist is non-empty (a
note pauses auto-approval so it can be handled first). Rationale length
(≤ 50 words), score (integer 0–10) and hard rule errors are validated on save
by the deterministic rule engine; soft warnings never open a card.
Measured on the 32 existing reviews (574 items): 55 cards instead of 266
under the old 4–10/unscored rule, with zero mechanical-clean items carded.
The reviewer submits the card decisions, comments and overall note, and the
agent records them with `tc_authoring_checklist_decide` (or
`tc_authoring_batch_decide` for a merged batch page).
`implement` on a `keep` item means keep the current value as it is (nothing is
written); `not_implement` on a `keep` item means the reviewer wants a different
value.

Answer-scoring cards show each option's answer text (looked up in
`data/TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv` by
`lib/answer-text.js`) instead of the bare option id; the option id is only a
fallback when the CSV has no row for it.

State lives in `<workspace>/.theocompass/authoring/<phase>_<id>.json` (for
denomination slices `<phase>_<scope>_<id>.json`; plain JSON, git-ignored). It
survives across turns so a review can be finished in a later message.

## Applying

`tc_authoring_apply` reads the current record from the admin API first, so
it never works from a stale snapshot, then sends one `PATCH` per task:

- question content → `PATCH /api/admin/questions/:id` (full `options` list)
- hidden scoring → `PATCH /api/admin/questions/:id/scoring` (per-option answer scores, when scoring items are approved) and `PATCH /api/admin/questions/:id/hidden` (all 12 axes when hidden items are approved)
- denomination → `PATCH /api/admin/denominations/:id` (changed profile fields
  + full `answers` array when any answer item is approved)

Items not marked `implement` are never included, and approved `keep` items
are never sent — they only get their `appliedAt` receipt. For question
content the checklist must cover the question wording and all three fields of
every option; for hidden scoring it must cover all 12 axes. If a target is
missing (even when every listed item is a `keep`), apply refuses to write and
lists the gaps. For denomination data the required targets follow the review
scope: the 7 profile fields for `all` and `metadata`, plus the 4 answer
fields (`answer_text`, `certainty`, `tolerance`, `option_ids`) of every
question in scope. Every planned write also runs the deterministic §4
preflight; violations refuse the write. On success each applied item gets an
`appliedAt` receipt. Applying again does nothing until new items are approved.

`tc_authoring_apply_batch` applies several reviews serially and refreshes the
repository exports once after the first successful write; `tc_authoring_export`
does the same refresh standalone after a single `tc_authoring_apply`.

## Configuration

- `THEOCOMPASS_ADMIN_CODE` (environment) — the admin code the worker expects
  in the `X-Admin-Code` header. Required at apply time for a deployed API;
  never put it in this plugin's config or in a commit. When the resolved API
  base URL is a loopback address (`127.0.0.1`, `localhost`, `::1`) and the
  variable is unset, the client uses the local `wrangler dev` code (`mod`),
  matching the worker's own local fallback (`isLocalRequest` in
  `theocompass-api/src/roadmap.ts`).
- `THEOCOMPASS_API_BASE` (environment) or `config.baseUrl` override — default
  `http://127.0.0.1:8787` (the local `wrangler dev` admin API).

After a successful apply, regenerate exports and precomputed data so the
public quiz reflects the change (the admin pages edit the database only; they
do not rebuild `precomputed/denomination_profiles.json`).

## Install (local link, same pattern as the validator)

Add to the harness profile `package.json`:

```json
"theocompass-authoring": "link:/Users/orian/Projects/TheoCompass/plugins/theocompass-authoring"
```

and enable the bundle so `cordis.patch.yml` inserts the plugin row, then
restart / reload the harness. `plugin_manager` installs a link spec the same
way.

## Tests

```sh
cd plugins/theocompass-authoring && node --test test/*.test.mjs
cd plugins/theocompass-authoring && node scripts/eval-authoring.mjs
cd plugins/theocompass-authoring && node scripts/authoring-metrics.mjs
```

The tests stub `globalThis.fetch` and use temporary workspaces; they do not
touch a real admin API or database.

- `scripts/eval-authoring.mjs` is the golden eval of `shared/rules/authoring.js`:
  one seeded bad fixture per deterministic rule id (the engine must report that
  exact rule; currently 26/26) and a replay of every review in
  `.theocompass/authoring` (any error-level finding fails; currently 32 reviews /
  574 items / 0 errors / 46 soft warnings). Its two suites also run as tests via
  `test/eval-authoring.test.mjs`.
- `scripts/authoring-metrics.mjs` prints the measured workflow numbers: session
  cost from the local DeepSeek Harness session logs (sessions that used the
  authoring workflow) and review load from the local review store under the
  exception-based card rule (`--json` for machine output, `--exclude <session-id>`
  to drop a session from the cohort, `--before <ISO date>` to pin one). Baseline
  before the workflow revamp: 30 authoring sessions, 4,031 model steps, 3.96M
  output tokens, 546.7M total tokens; 32 reviews / 574 items rendered 266 cards
  before and 55 cards (9.6%) now, with 0 mechanical items carded.

## Gold set, pilot measurement and blind verification (v2)

- **Gold fixtures** live in `fixtures/gold/<taskKey>.json` (one file per task;
  `denomination-data_quick_DENOM_001.json` is the seed, frozen from the
  audited quick review of DENOM_001, 127 items). A fixture stores only
  `key`, `target`, `label` and the reviewed `value` for every in-scope item.
- **Accuracy scoring:** `node scripts/eval-gold.mjs --review <review.json>
  [--min-stance 0.8] [--json]`. It reports item and per-field accuracy,
  full-stance accuracy (certainty + tolerance + option_ids all exact) and
  answer-text normalised match plus token-Jaccard similarity. A
  `not_implement` item counts as its `before` value; pending/implemented
  items count as their proposed value. Exit code 1 when a gold file or review
  is unreadable, or when `--min-stance` is set and missed.
- **Pilot cost window:** `node scripts/authoring-metrics.mjs --since <ISO>
  [--json]` counts only sessions whose last assistant message is at/after
  that instant. Record the window start before the pilot and compare the
  session cost, card count and agreement against the recorded baseline.
- **Blind verifier packet:** `node scripts/verifier-packet.mjs
  <review-path|taskKey> [--all] [--out <file>]` writes a fresh-context packet
  containing only carded items (or every item with `--all`): key, target,
  label, `before` → `value`, cited evidence with strength, and the question
  context + options from the cached brief. Certainty items also carry the
  answer's co-cited evidence as context (there is no certainty cap since
  2026-12-24); tolerance items carry the co-evidence. Rationale, attention
  score, comment, decision and auto flags are stripped. See
  `docs/AUTHORING_GUIDE.md#verifier` for the workflow and verdict format.
- **Verdict scoring:** `node scripts/verifier-packet.mjs <taskKey> --apply
  <verdicts.json>` compares the fresh verifier's implement / not_implement
  verdicts with the recorded review decisions and prints agreement and every
  override with its reason.
- **Baseline before v2** (recorded 2026-12-22 from the local session logs):
  88 authoring sessions, 7,038 model steps, 7.11M output tokens, 943.7M total
  tokens; 63 review files / 1,175 items / 169 cards (14.4%); quick save
  checklists averaged ~33.9 KB. The sparse-JSON bench reports 77.2% smaller
  emitted payload across 116 saved reviews; actual token/step/wall-clock gains
  need the pilot.

Tests: `test/gold.test.mjs` covers the gold fixture, scoring and the blind
verification packet/verdict scoring.

Docs: `docs/AUTHORING_GUIDE.md#verifier` records the historic cap-aware packet semantics and the first blind-run finding.

## Cost round: per-question evidence excerpts

`node scripts/evidence-excerpts.mjs <DENOM_ID> [--pack <file>] [--out <dir>] [--json]`
splits a researched pack (`docs/evidence-packs/<ID>.md`) into one small file per
question under `.theocompass/authoring/evidence/<ID>/`:

- `<QID>.md` — that question's ledger row verbatim, only the §4 caution lines
  that name it, and the §2 sources its evidence points at (compact: title,
  URL, strength). Falls back to `_sources.md` when nothing matches
  automatically.
- `_index.md` — bytes, caution count, matched sources, and a flag for rows
  whose ledger cell says TODO/unverified; read this first.
- `_sources.md` — every §2 source as one compact line (URL + strength).
- `_shared-cautions.md` — cautions that name no question.

A drafter opens the excerpt for the rows that need judgment instead of reading
the whole 26–54 KB pack. The script decides nothing. Tests:
`test/evidence-excerpt.test.mjs`.
