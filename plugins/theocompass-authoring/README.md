# theocompass-authoring

DeepSeek Harness host plugin for the TheoCompass data-authoring workflow.
It lets the agent generate or correct **one question or one denomination at a
time**, present every piece of data as a review checklist, and write to the
admin API only after the reviewer marks items **implement**.

The rules the generated data must follow are in
[`docs/DATA_AUTHORING_RULES.md`](../../docs/DATA_AUTHORING_RULES.md).

## Workflow order (always)

| # | Prompt example | Phase | Task key example |
|---|----------------|-------|------------------|
| 1 | "review/generate `GOD_01` answers, descriptions and labels" | `question-content` | `question-content:GOD_01` |
| 2 | "review/generate `GOD_01` hidden dimension scoring" | `question-hidden` | `question-hidden:GOD_01` |
| 3 | "review/generate `DENOM_001` quick mode answers and stance" | `denomination-data` | `denomination-data:quick:DENOM_001` |

One question / one denomination per task. Do not move to phase 2 for a
question until phase 1 is settled, and do not batch several questions or
denominations into one checklist.

### Denomination slices (`scope`)

`denomination-data` takes a `scope` so one denomination can be reviewed in
slices. Pass it to `tc_authoring_begin`; the scope is part of the task key.

| `scope` | Covers | Example task key |
|---------|--------|------------------|
| `all` (default) | profile + every answer row | `denomination-data:all:DENOM_001` |
| `metadata` | profile fields only (name, family, founded year, region, description, members, active) | `denomination-data:metadata:DENOM_001` |
| `quick` | questions with `include_quick` | `denomination-data:quick:DENOM_001` |
| `standard-extra` | `include_standard` minus `include_quick` | `denomination-data:standard-extra:DENOM_001` |
| `deep-extra` | `include_deep` minus `include_standard` and `include_quick` | `denomination-data:deep-extra:DENOM_001` |

The modes nest (`quick ⊆ standard ⊆ deep`), so the extra slices are the new
rows each mode adds. Older keys without a scope (`denomination-data:DENOM_001`)
still resolve to the `all` slice.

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
| `tc_authoring_begin` | Start (or resume) the checklist for `{ phase, id, scope? }`. Never resets an existing review. |
| `tc_authoring_checklist_save` | Replace the checklist with the **complete** item list for the task (no item cap). Each item: `key`, `target`, `label`, `kind` (`change` \| `keep`), `score` (0–10 review-attention score, higher = closer read), `before`, `value`, `rationale` (≤ 50 words), `sources`. New items start as `pending`; for an item whose target, before and value are unchanged, the reviewer's decision and comment are kept. A changed proposal resets its decision but keeps the comment. |
| `tc_authoring_checklist_get` | Read the current checklist and its decisions. |
| `tc_authoring_checklist_decide` | Record the reviewer's decisions and comments: `{ key: "implement" \| "not_implement" \| "pending" \| { decision?, comment? } }`, plus optional top-level `note` for the whole checklist. A comment alone leaves the decision unchanged. |
| `tc_authoring_apply` | Send **only approved, unapplied** items to the admin API. `dryRun: true` builds the request body without sending it. |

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
- **generate**: every piece is a `change` item with a freshly generated
  value, rationale and sources.

The checklist is a chat card rendered from the saved review JSON by
`scripts/render-checklist.mjs` (the pure builder is `lib/render.js`). Items
scored 4–10, plus unscored legacy items, are shown as cards with the target,
label, `before → value`, rationale, sources, the review-attention score
(0–10: 4–6 quick check, 7–10 read closely) and a two-way control —
  `Implement` / `Not implement` — plus an optional comment box. Items scored
  0–3 are **skimmable and always shown as a plain list, never as checklist
  cards**: no Implement / Not implement control, no comment box; they are
  recorded as `implement` unless the reviewer's overall note asks for details or
  a different decision. The reviewer submits the card decisions, comments and
  overall note, and the agent records them with `tc_authoring_checklist_decide`.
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
missing, apply refuses to write and lists the gaps. For denomination data the
required targets follow the review scope: the 7 profile fields for `all` and
`metadata`, plus the 4 answer fields (`answer_text`, `certainty`, `tolerance`,
`option_ids`) of every question in scope. On success each applied item gets an
`appliedAt` receipt. Applying again does nothing until new items are approved.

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
```

The tests stub `globalThis.fetch` and use temporary workspaces; they do not
touch a real admin API or database.
