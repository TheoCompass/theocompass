# theocompass-draft — design and behavior

This document records the parts of `theocompass-draft` that are not obvious
from the tool schema: why the plugin exists, how it talks to the model, what
it validates, and what it deliberately does not do.

## 1. Purpose and non-goals

The plugin is a **drafting** step in a larger TheoCompass editorial workflow.
It turns a denomination name, a set of question ids, and four allow-lists into
a structured draft that a person can review.

It is not:

- a D1 writer, migration tool, or data loader;
- a denomination creator or updater;
- a validator of theological correctness;
- a retry loop or a batch job.

The only external effect is one model call through `ctx.llm`. No SQL, no
Cloudflare credential, and no direct HTTP request exists in this package.

## 2. Composition

```text
index.js
  apply(ctx, config)
    └─ createTool(ctx, config)
         ├─ lib/route.js   resolveDraftConfig + resolveModelRoute
         ├─ lib/draft.js   validateDraftArgs + buildSystemPrompt
         │                 + parseDraftResponse + validateParsedDraft
         └─ lib/llm.js     collectDraftText over ctx.llm.stream()
```

`index.js` registers exactly one tool and declares `inject: ['tools', 'llm']`.
It imports no `@deepseek-ai/*` package at runtime. The plugin is installed as
a linked bundle, and the host resolves its own packages through a separate
resolution root, so relying on those imports would make the bundle fragile.
The two small pieces that would otherwise come from `dsh-tools` (argument
errors and the tool definition shape) are expressed directly.

## 3. Activation

`resolveDraftConfig` runs inside `apply`, so a malformed pin fails activation
loudly rather than at the first tool call:

- `provider` and `model` are optional, but must be set together.
- `maxTokens`, when present, must be a positive integer.
- `temperature`, when present, must be a finite number from 0 to 2.
- Unknown config fields are ignored.

An empty `config: {}` is valid and means "follow the harness default model".

## 4. Model route resolution

At execute time, not activation time:

1. If both `config.provider` and `config.model` are set, use them.
2. Otherwise read `ctx.get('agentDefaultModel')` and call
   `currentSelection()`. If it returns a non-empty provider and model, use
   them and forward `reasoningEffort` when present.
3. Otherwise throw a configuration error that names both remedies.

The default-model service is accessed through `ctx.get` rather than an
injection because the required inject list is exactly `['tools', 'llm']`.
This follows the **default** selection, not a per-session override; pin the
route in config when a deterministic model matters.

## 5. Prompt

The system prompt contains five JSON-encoded fields:

```text
Denomination name: "..."
Question ids: ["...", ...]
Allowed families: ["...", ...]
Allowed certainty values: ["...", ...]
Allowed tolerance values: ["...", ...]
```

JSON encoding keeps a name containing quotes or newlines from changing the
prompt's field structure. The prompt then states the answer shape and ends
with the exact output instruction:

> Return ONLY a JSON object with two arrays: answers (objects with
> question_id, certainty, tolerance, answer_text) and family (one of the
> allowed families). Include exactly one answer for every requested question
> id, with no duplicates. Do not include any prose, markdown, or explanation.

The user message is the fixed sentence `Draft the answers now.`; all variable
content lives in the system prompt.

## 6. Streaming call

`ctx.llm` exposes `stream(options)` returning an async iterable of chunks, not
a `complete()` promise. The plugin builds a hand-written one-shot request:

```js
{
  provider, model,
  reasoningEffort?,      // forwarded only from the default selection
  messages: [{ role: 'user', content: [{ type: 'text', text: 'Draft the answers now.' }] }],
  system,
  maxTokens?,            // only when configured
  temperature?,          // only when configured
  signal?,               // exec.signal when the host supplied one
}
```

`collectDraftText` accumulates `text-delta` chunks. If an adapter emits no
text delta at all, it falls back to the text carried by `block-end` blocks so
a single response is never counted twice. A terminal `finish` chunk with
`reason.kind` `"error"` or `"aborted"` becomes a thrown `DraftLlmError` with
the provider's `code` and message. A `stop` or `max-tokens` finish ends the
loop and lets the parser decide what to do with the text.

The call is canceled through `exec.signal`; the plugin also checks the signal
between chunks.

## 7. Parsing and validation

`parseDraftResponse` is intentionally two-stage:

1. `JSON.parse` in a `try`/`catch`. Any syntax failure returns
   `{ ok: false, error: 'parse_failed', raw }`. It never returns a thrown
   error for model text.
2. A parsed value is validated structurally and semantically:

| Check | Violation example |
| --- | --- |
| Root is an object | `<root>: expected a JSON object` |
| `answers` is a non-empty array | `answers: expected an array` |
| Each answer is an object | `answers[0]: expected an object` |
| `question_id` is allowed | `answers[0].question_id: "q9" is not in questionIds` |
| `certainty` is allowed | `answers[0].certainty: "Maybe" is not in allowedCertainty` |
| `tolerance` is allowed | `answers[0].tolerance: "Strict" is not in allowedTolerance` |
| `answer_text` is non-empty | `answers[0].answer_text: expected a non-empty string` |
| Every requested id is present | `answers: missing an answer for question_id "q2"` |
| Every requested id is unique | `answers: question_id "q1" appears 2 times (answers[0], answers[1]); exactly one answer is required` |
| `family` is allowed | `family: "Other" is not in allowedFamilies` |

Every violation is collected; validation does not stop at the first one.
`ok` is `true` only when the array is empty. A syntactically valid non-object
root is normalized to `draft: {}` so the tool result still matches its output
schema.

Matching is exact. The caller's own strings are trimmed once during argument
validation; returned values are not trimmed or case-folded, so a near miss is
reported rather than silently accepted.

Completeness is enforced by identity. Every requested id must appear exactly
once; the report names each missing id and each id that appears more than
once. The check is about coverage, not quality: it does not judge whether an
answer is substantive or theologically adequate. If the caller supplies the
same id twice, the requested set is collapsed for the check, so one answer
satisfies both entries.

## 8. Read-only guarantee

There is no D1 code path:

- no `fetch` call in the package;
- no Cloudflare account id, database id, or token in config;
- no SQL constant;
- no import of `theocompass-d1-schema` or a D1 client.

The result is a value returned to the caller. Persistence is out of scope.

## 9. Failure taxonomy

| Situation | Surface |
| --- | --- |
| Bad tool arguments | thrown `ToolArgsError`, code `INVALID_ARGS` |
| Bad plugin config | activation-time `Error` |
| No route | execute-time `Error` naming config and default model |
| Provider/stream failure | thrown `DraftLlmError` with `code` and `failure` |
| Cancellation | `DraftLlmError`, code `ABORTED` |
| Non-JSON text | `{ ok: false, error: 'parse_failed', raw }` |
| Wrong shape / disallowed values | `{ ok: false, draft, violations }` |

The split is intentional: transport and configuration problems are tool
failures, while "the model returned something unusable" is a normal drafting
outcome the caller can inspect and retry.

## 10. Limits and future work

- One model call per execution; no batch mode.
- No response caching.
- No semantic check that `family` fits the denomination.
- No automatic repair of a parse failure.
- No session id or request purpose is attached to the one-shot call, so it is
  not part of the conversation's replay log.

A write-capable follow-up would be a separate tool with its own explicit
approval path; it must not be folded into this drafting tool.

## 11. Tests

`test/draft.test.mjs` uses `node:test` and a fake `ctx.llm.stream()`:

- clean draft and default-route call;
- all four violation categories in one response;
- a missing requested id;
- a duplicate requested id;
- every requested id missing when `answers` is empty;
- parse failure with raw text;
- non-object root;
- missing `answer_text`;
- terminal stream error with provider code;
- pinned route plus `maxTokens` / `temperature`;
- block-end fallback;
- malformed arguments before any model call;
- partial provider/model pin rejection;
- argument trimming.

Run with:

```
cd plugins/theocompass-draft
node --test test/*.test.mjs
```
