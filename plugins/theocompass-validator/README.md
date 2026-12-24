# theocompass-validator

A DeepSeek Harness (**DSH**) tool plugin. It registers one tool,
`validate_theocompass_csv`, which reads one of the TheoCompass master exports
with a strict RFC 4180 reader and checks the integrity rules that tie the
exports together:

```json
{
  "ok": false,
  "errors": [
    {
      "row": 18,
      "column": "Q5_Certainty",
      "rule": "certainty_allowed",
      "message": "unknown certainty \"Pretty sure\"; allowed: Certain, Pretty Sure, Leaning, Not Sure. Did you mean \"Pretty Sure\"?"
    }
  ],
  "summary": "Denominations.csv: denominations + doctrine matrix — 120 data rows, 402 columns, comma-separated. 1 error — certainty_allowed 1. References: Questions.csv (14 rows), ..."
}
```

## Installation

Ask the harness to install the bundle from this directory. The declared engine
range `>=0.2.2-0 <0.3.0` matches the current host (a 0.2.2 release candidate),
so no version exemption is needed:

```
plugin_manager install_bundle /Users/orian/Projects/TheoCompass/plugins/theocompass-validator
```

The bundle patch (`cordis.patch.yml`) inserts one plugin row with id
`theocompass-validator`; do not add a second `insert` — the tool would be
registered twice.

## Usage

Call `validate_theocompass_csv` with a `filePath` to any one master export
(CSV or TSV). Relative paths resolve against the session working directory.
The tool recognises the table from its **header row**, not its file name, so
renamed exports still work:

| Header signature | Dataset | Cross-table rules |
| --- | --- | --- |
| `Question_ID` (+ `Category` + axis columns) | hidden dimensions | axis only |
| `Question_ID` | questions | none (it is itself a reference) |
| `Answer_ID` + `Answer` + axis columns | unified answer options + scoring matrix | axis + pairing |
| `Answer_ID` + `Answer` | answer options | pairing vs `answer_scoring` |
| `Answer_ID` + axis columns | answer scoring | pairing vs `answer_options` |
| `Denomination_ID` + `Denomination_Name` | denominations wide matrix | questions, answers, families, labels, descriptions |
| `Family_ID` + `Family_Name` | denomination families | none |

Cross-table rules find the sibling exports in the validated file's folder,
its `data/` child, and the parent's `data/` folder. A reference that cannot be
found is reported as a file-level error, and the dependent rule is skipped the
way the summary describes — the result never silently pretends a cross-check
ran.

## Rules

| Rule id | What is checked | Row / column reported |
| --- | --- | --- |
| `csv_syntax` | RFC 4180 reader problems: text after a closing quote, unterminated quote, missing header. A quote inside an unquoted field is prose and stays literal (Excel writes TSV that way). | record line / offending column |
| `csv_column_count` | A data row has a different field count than the header (unquoted delimiter or missing field shifts every following column). | record line / — |
| `unrecognized_dataset` | Header matches none of the master tables. | 0 / — |
| `reference_file_missing` | A sibling export a cross-table rule needs cannot be found or parsed. | 0 / — |
| `answer_option_scoring_pairing` | Every `answer_options.id` has exactly one `answer_scoring.answer_id` row and vice versa; duplicate ids on either side are reported. | offending row / `Answer_ID` |
| `denomination_question_exists` | Every `QID_Answer` column's question id exists in `questions.Question_ID`. | 1 / `<QID>_Answer` |
| `denomination_answer_text_matches_option` | A `<QID>_Answer` cell matches one of that question's `Answer` texts; a `", "`-joined multi-select cell is checked part by part. | record line / `<QID>_Answer` |
| `certainty_allowed` | `<QID>_Certainty` ∈ {`Certain`, `Pretty Sure`, `Leaning`, `Not Sure`}; blank without a tolerance is an error. | record line / `<QID>_Certainty` |
| `tolerance_allowed` | `<QID>_Tolerance` ∈ {`Discerning`, `Charitable`, `Extremely Accepting`, `Opposed`, `Salvation issue`}; blank without a certainty is an error. | record line / `<QID>_Tolerance` |
| `denomination_family_known` | Every `Denomination_Family` value exists in `denomination_families.Family_Name`; an empty family is an error; a case-only mismatch says so. | record line / `Denomination_Family` |
| `active_description_empty` | Rows with `Is_Active` in {1, true, yes, y, t} carry a non-empty `Description`. | record line / `Description` |
| `axis_columns_missing` | Each of the 12 stored axis columns is present. | 1 / axis name |
| `axis_numeric` | Axis cells are plain decimal numbers, or an explicit `N/A` for a not-applicable axis. | record line / axis header |
| `axis_range` | Axis numbers lie within 0–100. | record line / axis header |

Three details that surprise people:

- A row with **both** `certainty` and `tolerance` blank is an unanswered
  matrix cell and is skipped; a blank on one side only is a missing judgement
  and is reported.
- Multi-select answers are `", "`-joined answer texts. Because the texts
  themselves contain commas, the splitter matches the whole cell against the
  known option list instead of splitting on commas blindly.
- The v2.0 exports store twelve per-answer score axes
  (`Theol_Cons_Lib`, `Social_Cons_Lib`, `Counter_Pro_Modern`, `Super_Nat`,
  `Cult_Sep_Eng`, `Cleric_Egal`, `Div_Hum_Agency`, `Commun_Indiv`,
  `Liturg_Spont`, `Sacram_Funct`, `Literal_Crit`, `Intellect_Exper`) plus an
  optional derived `Denom_Fam_Score` thirteenth column. The twelve are
  required; a present thirteenth is validated by the same rules (numeric
  0–100, or an explicit `N/A`).

Header matching is tolerant: case and punctuation are ignored
(`Denomination ID`, `denomination_id`, `DenominationID` all resolve), blank
header cells become `Column 7` in reports, and duplicate names resolve to the
first occurrence.

## Output

The tool always returns the declared JSON object:

- `errors[]` — `{row, column, rule, message}`; `row` is the 1-based physical
  line where the record starts (header is line 1; `0` = file level); `column`
  is the header cell as written in the file; `message` names the offending
  value.
- `summary` — file, kind, row/column count, delimiter, per-rule error counts,
  the reference files used (with row counts), and notes such as "3 question
  columns" or "answer_options reference not found".
- `ok` is `true` exactly when `errors` is empty.
- Errors are sorted by line, then column; the list is capped at **500**
  entries and the summary states the true total when it was truncated.

In the chat the tool renders a compact report: a `PASS`/`FAIL` line with the
summary, then the first 12 findings as
`line 18, "Q5_Certainty" [certainty_allowed]: ...`.

## Parser

`lib/csv.js` is a character-level reader, not a comma splitter:

- BOM tolerated; `\n`, `\r\n` and lone `\r` end records;
- quoted fields may contain the delimiter, newlines and `""` escapes;
- after a closing quote only a delimiter or line end is accepted;
- a quote inside an unquoted field is a syntax error carrying the record's
  physical line;
- blank lines are dropped; record `line` is the physical line the record
  **starts** on, so embedded newlines do not shift later row numbers;
- the delimiter is `.tsv`/`.csv` by extension, otherwise detected by counting
  tabs vs commas outside quotes on the first line; a comma-first parse that
  yields a single header field retries with a tab.

No repair is attempted: every malformed construct above becomes an error with
a row number.

The plugin has no runtime dependencies. It calls the shipped
`@deepseek-ai/dsh-tools` `defineTool` when the host makes it resolvable and
otherwise uses the repository's `shared/tools/define-tool.js`, which
implements the same definition shape, parameter/output DSL, argument
validation and `ToolArgsError`. This matters
because the plugin manager installs a local directory as a *link*, and a
linked plugin does not share the host's module resolution root.

## Development

```
node --test test/      # 25 tests against the real v2.0 fixtures, ~1.3 s
```

```
index.js        plugin entry: defineTool, inject ['tools'], renderer wiring
../shared/tools/define-tool.js  API-identical defineTool mirror shared by both plugins
lib/csv.js      strict RFC 4180 reader (parseDelimited, sniffDelimiter)
lib/table.js    Table view, file loading, sibling reference discovery
lib/schema.js   axis registry, dataset detection, allowed label sets
lib/rules.js    every rule, error shape, multi-select splitter
lib/validate.js pipeline: resolve file, load references, run, sort, cap
lib/report.js   summary builder and chat renderer
docs/DETAIL.md  rule-by-rule specification and edge cases
```

## License

MIT - see [LICENSE](LICENSE).
