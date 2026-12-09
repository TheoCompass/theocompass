# theocompass-d1-schema - detail

Companion to `README.md`. This document records what the shipped code does and
where each guarantee lives.

## 1. Runtime shape

The package is a Host-only DSH bundle:

- `index.js` exports `name`, `inject: ['tools']` and `apply(ctx, config)`.
- `apply` validates `config.databaseId` with `resolveDatabaseId` and registers
  four tool definitions from `buildTools`.
- `lib/d1.js` owns the HTTP call. It imports nothing from `dsh-d1` or from any
  other plugin, so the two can be installed, upgraded, or removed
  independently.
- `lib/queries.js` owns the SQL constants and the JSON shaping.

No build step is required. The runtime uses global `fetch` and
`AbortSignal.any`; the test suite additionally uses `node:sqlite` (Node 22.5+).

## 2. Credentials and config

| Source | Field | Rule |
| --- | --- | --- |
| Environment | `CLOUDFLARE_ACCOUNT_ID` | Required, trimmed, 32 hex characters. |
| Environment | `CLOUDFLARE_D1_TOKEN` | Required, trimmed, printable ASCII only. |
| Config | `databaseId` | Required UUID, lower-cased. |

`resolveCredentials` runs on every tool call, so a rotated token is picked up
without reloading the bundle. The token is passed only to the `Authorization`
header of the request; it is not stored on the client, logged, or echoed.
`databaseId` is validated in `apply`, so a bad config fails activation rather
than producing four permanently broken tools.

## 3. HTTP contract

```
POST https://api.cloudflare.com/client/v4/accounts/{account}/d1/database/{db}/raw
Authorization: Bearer <token>
Content-Type: application/json

{ "sql": "SELECT * FROM (\n<inner select>\n) LIMIT 1001" }
```

The `/raw` endpoint is used because it returns
`result[i].results = { columns, rows }`, preserving column names even for an
empty result and keeping duplicate names distinct. The last statement's result
is the one returned (every tool sends exactly one statement).

Each request has a 30-second timeout and is fused with the harness's
`exec.signal` through `AbortSignal.any`, so cancelling the tool aborts the HTTP
request too.

## 4. Read-only guard

Two layers:

1. **Static SQL.** The four statements are constants. No tool exposes a SQL,
   table, or filter parameter; there is no interpolation path.
2. **Lexical guard.** `assertReadOnlySelect` rejects an empty string, a
   multi-statement string, and anything whose first keyword is not
   `SELECT`, `WITH`, or `EXPLAIN`. `guardedSelect` then wraps the statement as
   `SELECT * FROM (…) LIMIT 1001`.

The `LIMIT 1001` wrapper is present in every request body, including the three
audits whose result sets are naturally small.

## 5. Tool semantics

### tc_audit_denominations

Returns one object per `denominations.is_active = 1` row. The aggregation is:

- `answer_count`: `COUNT(*)` over `denomination_answers` for the denomination.
- `quick_questions_total`: `COUNT(*)` over `questions` with `include_quick = 1`.
- `quick_questions_missing`: quick questions with no matching
  `denomination_answers` row (`denomination_id`, `question_id`).
- `quick_answered`: `quick_questions_total - quick_questions_missing`.
- `flagged`: true when `quick_questions_total > 0` and `quick_answered = 0`.

The answer aggregate is computed once in a derived table and left-joined, so
denominations without any answers still appear with zeros.

### tc_audit_selected_options

Uses `NOT EXISTS` against `answer_options` on the pair
`(question_id, answer_text)`. The inner query has `LIMIT 101`; shaping returns
the first 100 and sets `truncated` when the 101st row proves more exist. The
comparison is exact (SQLite string equality), so whitespace or a joined
multi-select string does not match.

### tc_dataset_summary

A single row of scalar subqueries: the `app_meta` value for key
`dataset_version`, then `COUNT(*)` for `questions`, `answer_options`,
`answer_scoring`, `denominations`, `denomination_answers`,
`denomination_selected_options`, and `denomination_families`. When the
`app_meta` row is missing, `dataset_version` is `""` and
`dataset_version_present` is `false` (the tool never invents a version).

### tc_stale_denominations

Active denominations where no `denomination_compass_coordinates` row exists
for `mode = 'quick'`. `NOT EXISTS` is used so duplicate coordinate rows cannot
hide a denomination.

## 6. Error handling

`lib/d1.js` reads the body as text, then parses it. The failure paths are:

| Condition | Error |
| --- | --- |
| Non-2xx, or `success !== true`, or zero result statements | `D1ApiError` with `HTTP <status>` and the joined `errors[].message` values (plus `[code N]`). |
| Per-statement `success: false` | `D1ApiError` with the statement's `error` text. |
| Body is not JSON | `D1ApiError` with `HTTP <status>` and `response was not valid JSON`. |
| `fetch` rejects (DNS, TLS, timeout, cancel) | `Error` with `D1 request failed: <reason>`; cancellation and timeout are classified first. |

All upstream text is passed through `redact`, which replaces the token with
`<redacted>`.

## 7. Non-goals

- No writes, migrations, schema changes, or repairs.
- No model-supplied SQL.
- No pagination. The 1001-row guard is a safety cap, not a paging API.
- No caching. Each tool call is one fresh request.
