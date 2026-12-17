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
| 3 | "review/generate `DENOM_001` data" | `denomination-data` | `denomination-data:DENOM_001` |

One question / one denomination per task. Do not move to phase 2 for a
question until phase 1 is settled, and do not batch several questions or
denominations into one checklist.

## Tools registered

| Tool | Purpose |
|------|---------|
| `tc_authoring_begin` | Start (or resume) the checklist for `{ phase, id }`. Never resets an existing review. |
| `tc_authoring_checklist_save` | Replace the checklist with proposed items. Each item: `key`, `target`, `label`, `value`, `rationale`, `sources` (and optional `before`). Saved as `pending`; any earlier decision and apply receipt is cleared. |
| `tc_authoring_checklist_get` | Read the current checklist and its decisions. |
| `tc_authoring_checklist_decide` | Record the reviewer's decisions: `{ key: "implement" \| "not_implement" \| "pending" }`. |
| `tc_authoring_apply` | Send **only approved, unapplied** items to the admin API. `dryRun: true` builds the request body without sending it. |

### Target grammar

- Question content: `option:<OPTION_ID>:answer_text` | `:description` | `:theological_label`
- Question hidden scoring: `hidden:<AxisKey>` (case-insensitive, 0–100 or `"N/A"` / `null`)
- Denomination: `denomination:<name|family|founded_year|region_origin|description|est_members_global|is_active>`
- Denomination answer: `answer:<QUESTION_ID>:answer_text` | `:certainty` | `:tolerance` | `:option_ids`

`est_members_global` is a single number (the admin API and `REAL` column do
not carry ranges). Certainty / tolerance values must be one of the admin
labels; `""` clears. `answer_text` and `option_ids` cannot both be given for
the same question in one apply.

## Review checklist

The checklist is a chat card rendered from the JSON returned by the tools.
Every item shows the target, label, `before → value`, rationale, sources and a
three-way choice — **Implement / Not implement / Undecided** — so a review is
a few clicks. The reviewer sends the resulting map back in a message and the
agent records it with `tc_authoring_checklist_decide`.

State lives in `<workspace>/.theocompass/authoring/<phase>_<id>.json` (plain
JSON, git-ignored). It survives across turns so a review can be finished in a
later message.

## Applying

`tc_authoring_apply` reads the current record from the admin API first, so
it never works from a stale snapshot, then sends one `PATCH` per task:

- question content → `PATCH /api/admin/questions/:id` (full `options` list)
- hidden scoring → `PATCH /api/admin/questions/:id/hidden` (all 12 axes)
- denomination → `PATCH /api/admin/denominations/:id` (changed profile fields
  + full `answers` array when any answer item is approved)

Items not marked `implement` are never included. On success each applied item
gets an `appliedAt` receipt. Applying again does nothing until new items are
approved.

## Configuration

- `THEOCOMPASS_ADMIN_CODE` (environment, required at apply time) — the admin
  code the worker expects in the `X-Admin-Code` header. Never put it in this
  plugin's config or in a commit.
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
