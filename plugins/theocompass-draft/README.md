# theocompass-draft

A DeepSeek Harness (**DSH**) tool plugin with one **drafting-only** tool:
`draft_denomination`. It asks the selected model for a JSON draft, validates
every question id and enum against the caller's allow-lists, requires each
requested question id exactly once, and returns the draft plus any violations.

It has **no D1 client and no write path**. It cannot create, update, or delete
a denomination.

| Tool | Purpose |
| --- | --- |
| `draft_denomination` | Draft answers for a denomination, constrained to the supplied question ids, family names, certainty values, and tolerance values. |

## Installation

Install the bundle from this directory:

```
plugin_manager install_bundle /Users/orian/Projects/TheoCompass/plugins/theocompass-draft
```

The patch inserts one plugin row with id `theocompass-draft`. Do not add a
second `insert`; override that row's config from your own profile patch
instead.

## Configuration

Every field is optional.

| Field | Default | Meaning |
| --- | --- | --- |
| `provider` | harness default | Provider route. Must be set together with `model`. |
| `model` | harness default | Provider-owned model id. Must be set together with `provider`. |
| `maxTokens` | omitted | Optional positive integer passed to the model call. |
| `temperature` | omitted | Optional number from 0 to 2 passed to the model call. |

With no config, the tool reads `agentDefaultModel.currentSelection()` at call
time, so it follows a saved default-model change without a reload. To pin a
route deterministically, set both fields:

```yaml
- insert:
    - id: theocompass-draft
      name: 'theocompass-draft'
      config:
        provider: 'deepseek'
        model: 'deepseek-chat'
        maxTokens: 4096
        temperature: 0.2
```

The bundle patch ships `config: {}`, which means "follow the harness default
model". If no default model is configured, the tool call fails with a message
naming both ways to supply one.

## Tool arguments

```json
{
  "denominationName": "Grace Fellowship",
  "questionIds": ["q1", "q2"],
  "allowedFamilies": ["Baptist", "Methodist"],
  "allowedCertainty": ["Certain", "Pretty Sure"],
  "allowedTolerance": ["Discerning", "Charitable"]
}
```

All five fields are required. Each array must contain at least one non-empty
string; leading and trailing whitespace is trimmed. Missing or malformed
arguments fail with code `INVALID_ARGS` before the model is called.

## Tool result

A valid response with no violations:

```json
{
  "ok": true,
  "draft": {
    "answers": [
      {
        "question_id": "q1",
        "certainty": "Certain",
        "tolerance": "Discerning",
        "answer_text": "We hold this answer with conviction."
      }
    ],
    "family": "Baptist"
  },
  "violations": []
}
```

A parsed response with disallowed values keeps the draft and lists every
problem:

```json
{
  "ok": false,
  "draft": {
    "answers": [
      {
        "question_id": "q9",
        "certainty": "Maybe",
        "tolerance": "Strict",
        "answer_text": "An answer."
      }
    ],
    "family": "Other"
  },
  "violations": [
    "answers[0].question_id: \"q9\" is not in questionIds",
    "answers[0].certainty: \"Maybe\" is not in allowedCertainty",
    "answers[0].tolerance: \"Strict\" is not in allowedTolerance",
    "answers: missing an answer for question_id \"q1\"",
    "answers: missing an answer for question_id \"q2\"",
    "family: \"Other\" is not in allowedFamilies"
  ]
}
```

A non-JSON model response returns the raw text instead of a draft:

```json
{
  "ok": false,
  "error": "parse_failed",
  "raw": "Here is your draft: ..."
}
```

## Validation rules

For every `answers[i]`:

- `question_id` must be a non-empty string present in `questionIds`.
- `certainty` must be an exact member of `allowedCertainty`.
- `tolerance` must be an exact member of `allowedTolerance`.
- `answer_text` must be a non-empty string.

At the root:

- The parsed value must be a JSON object.
- `answers` must be a non-empty array.
- Every id in `questionIds` must appear exactly once across `answers`; a
  missing or duplicate id is reported.
- `family` must be an exact member of `allowedFamilies`.

`ok` is `true` only when there are zero violations. Matching is exact after
the caller's values are trimmed; the tool does not silently map near-miss
values.

## Read-only guarantee

- The plugin imports no D1 client and makes no direct network request.
- Its only external effect is one model call through the host-owned
  `ctx.llm` service.
- It contains no `INSERT`, `UPDATE`, `DELETE`, or DDL.
- It returns a draft; a human or a separate write-capable workflow decides
  whether to persist it.

## Failure behavior

- Malformed tool arguments: `INVALID_ARGS`, before any model call.
- Missing model route: a message naming `config.provider` / `config.model` and
  the harness default model.
- Adapter/stream failure: `DraftLlmError` carrying the provider failure code
  (for example `RATE_LIMIT`) and message.
- Cancellation: `ABORTED`.
- Non-JSON output: `error: "parse_failed"` with `raw`, not a thrown tool error.
- JSON with the wrong shape or bad values: `ok: false` with `violations`, not
  a thrown tool error.

## Limits

- One model call per tool execution. The harness may retry inside that call;
  the plugin adds no retry loop.
- Completeness is checked by identity only: the tool verifies that every
  requested id appears exactly once, not that its answer is substantive or
  theologically complete.
- There is no schema-level guarantee that `family` is semantically appropriate
  for the denomination; it is only checked against the allow-list.
- Long drafts can hit the model's output-token limit. A truncated response is
  usually reported as `parse_failed`.

## Tests

```
cd plugins/theocompass-draft
node --test test/*.test.mjs
```

The suite uses a fake `ctx.llm.stream()` and covers clean drafts, every
violation category, parse failure, non-object roots, stream errors, pinned
routes, block-end fallback, argument validation, missing and duplicate
question ids, and partial config pins.
