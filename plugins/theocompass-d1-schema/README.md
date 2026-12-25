# theocompass-d1-schema

A DeepSeek Harness (**DSH**) tool plugin with four **read-only** Cloudflare D1
audit tools for the TheoCompass schema. It speaks the D1 HTTP API directly
(`POST /accounts/{account}/d1/database/{db}/raw`); it does not import or depend
on `dsh-d1` at runtime.

| Tool | Answers |
| --- | --- |
| `tc_audit_denominations` | Which active denominations exist, how many answer rows they have, and which have **zero quick-mode answers**. |
| `tc_audit_selected_options` | Which `denomination_selected_options.answer_text` values match no `answer_options.answer_text` for the same question. |
| `tc_dataset_summary` | `app_meta.dataset_version` plus row counts for the seven schema tables. |
| `tc_stale_denominations` | Which active denominations have no quick-mode `denomination_compass_coordinates` row. |

All four return structured JSON. No tool accepts SQL or any other input.

## Installation

Install the bundle from this directory. The declared engine range
`>=0.2.2-0 <0.3.0` matches the 0.2.2 release candidate host:

```
plugin_manager install_bundle /Users/orian/Projects/TheoCompass/plugins/theocompass-d1-schema
```

The patch inserts one plugin row with id `theocompass-d1-schema`. Do not add a
second `insert`; override that row's config from your own profile patch
instead.

## Configuration

Two environment variables are required. They are read at call time and are
never stored in plugin config:

| Variable | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | 32-hex Cloudflare account id. |
| `CLOUDFLARE_D1_TOKEN` | Cloudflare API token allowed to read the D1 database. |

The only config field is `databaseId`. The bundle patch ships the production id
from `theocompass-api/wrangler.jsonc`:

```yaml
- insert:
    - id: theocompass-d1-schema
      name: 'theocompass-d1-schema'
      config:
        databaseId: '256b4e36-633c-46fa-8ec7-9e79eba91823'
```

To target another database (for example staging), override the row in your
profile patch:

```yaml
- id: theocompass-d1-schema
  config:
    databaseId: '<the target D1 database UUID>'
```

Launch the harness with the two variables set in its environment. If
`databaseId` is missing or not a UUID, plugin activation fails loudly. If
either credential is missing, every tool call fails with a message naming the
missing variable.

## Example results

`tc_dataset_summary` against the checked-in `theocompass-api/seed.sql` fixture:

```json
{
  "dataset_version": "2026.12.01-6e7aaeae",
  "dataset_version_present": true,
  "row_counts": {
    "questions": 125,
    "answer_options": 222,
    "answer_scoring": 222,
    "denominations": 230,
    "denomination_answers": 7260,
    "denomination_selected_options": 7260,
    "denomination_families": 47
  }
}
```

`tc_audit_denominations` returns one row per active denomination:

```json
{
  "active_count": 169,
  "flagged_count": 0,
  "denominations": [
    {
      "id": "DENOM_032",
      "name": "Roman Catholic Church (Latin Rite)",
      "family": "Roman Catholicism & Western Medieval",
      "answer_count": 32,
      "quick_questions_total": 30,
      "quick_questions_missing": 0,
      "quick_answered": 30,
      "flagged": false
    }
  ]
}
```

`flagged` is `true` exactly when `quick_answered` is 0 and quick-mode questions
exist — the "zero quick-mode answers" alert.

`tc_audit_selected_options` returns at most 100 rows and reports truncation:

```json
{
  "count": 100,
  "truncated": true,
  "rows": [
    {
      "denomination_id": "DENOM_002",
      "question_id": "CHR_13",
      "answer_text": "Women may be ordained as deacons, but not as pastors or priests, No, all formal leadership and teaching roles are reserved for men"
    }
  ]
}
```

`tc_stale_denominations`:

```json
{ "mode": "quick", "count": 0, "denominations": [] }
```

## Read-only guarantee

- Every tool runs a fixed `SELECT` constant from `lib/queries.js`; no model
  input reaches SQL.
- `lib/d1.js` rejects anything that is not a single `SELECT` / `WITH` /
  `EXPLAIN` statement and wraps it as `SELECT * FROM (…) LIMIT 1001` before
  the request is sent.
- The plugin never calls a write endpoint and contains no `INSERT`, `UPDATE`,
  `DELETE`, or DDL.

## Failure behavior

Any D1 error is thrown as a tool failure, never returned as empty data:

- HTTP status and the upstream D1 message are included, e.g.
  `D1 API error (HTTP 403): Authentication error [code 10000]`.
- Non-JSON responses report the HTTP status.
- The API token is redacted from all messages.
- A network failure or timeout is reported with the reason.

## Limits

- The outer guard caps every result at 1001 rows. With the current dataset this
  never truncates the denomination or summary audits.
- `tc_audit_selected_options` intentionally returns at most 100 rows; use
  `truncated` to see whether more mismatches exist.
- The plugin is read-only by design. It cannot fix the rows it reports.

## Tests

```
cd plugins/theocompass-d1-schema
node --test test/*.test.mjs
```

The suite exercises the HTTP client with a stubbed `fetch` and runs all four
SQL constants against `theocompass-api/seed.sql` in an in-memory
`node:sqlite` database. The SQL tests skip when that fixture is absent (for
example when the bundle is copied outside the repository).
