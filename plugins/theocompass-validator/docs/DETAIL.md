# theocompass-validator - detail

Companion to `README.md`. Everything below describes the shipped code, rule by
rule; the locale metadata points the plugin manager here.

## 1. Input resolution and dataset detection

- `filePath` is resolved against the session working directory
  (`exec.agent.session.header.cwd`), falling back to `process.cwd()`.
- The path must exist and be a regular file. Anything else (missing file,
  directory, socket) is a file-level failure with rule `file_unreadable`
  (or `csv_syntax` when a readable file has no header row).
- The file is read as UTF-8 and capped at 64 MiB (`MAX_FILE_BYTES`); a larger
  file fails loudly rather than being truncated.
- The delimiter comes from the extension (`.tsv`/`.tab` → tab, `.csv` →
  comma). Other suffixes count tabs vs commas outside quotes on the first
  physical line. After parsing with the preferred delimiter, if the header has
  at most one field the other delimiter is tried, and it wins when it yields
  more header fields.
- The dataset kind is detected from the **header**, not the file name
  (`schema.detectKind`), in this order:
  `Denomination_ID` + `Denomination_Name` → denominations;
  `Family_ID` + `Family_Name` → families;
  `Answer_ID` + axes + `Answer` → unified answer matrix;
  `Answer_ID` + axes → answer scoring;
  `Answer_ID` + `Answer` → answer options;
  `Category` + `Question_ID` + axes → hidden dimensions;
  `Question_ID` → questions; otherwise `unknown`.
- Header cells are matched after normalization (lowercase, alphanumerics
  only), so `Denomination ID`, `denomination_id` and `DenominationID` are the
  same column. The first occurrence wins; blank header cells get the label
  `Column <position>` for reports.

## 2. Reference discovery

A cross-table rule needs sibling exports. `table.resolveReferences` searches:

1. the validated file's folder;
2. `<folder>/data/` when it is a directory;
3. `<parent of folder>/data/` when it differs and is a directory.

Each candidate file (`.csv`, `.tsv`, `.txt`, not hidden, not the validated
file itself) is probed by reading only its first 256 KiB and looking at the
header, so probing does not parse whole exports. Candidates are bucketed by
kind. Selection per kind (`pickCandidate`):

- name hints first (`question_master`, `questions`; `famil`; `scoring`,
  `answer`; `options`; `hidden`; `denomination`), then the shortest file name,
  then lexicographic order;
- discovery stops once six buckets are known (the seventh is not needed), so a
  folder full of unrelated CSVs stays cheap.

`answer_matrix` and `answer_options` are interchangeable as the answer source
where allowed. The requirements per kind are in `validate.REQUIRED_REFERENCES`:

| Validated kind | Needs |
| --- | --- |
| denominations | questions, answer matrix/options, families |
| answer_options | answer_scoring |
| answer_scoring | answer_options |
| answer_matrix | none (it carries both halves) |
| questions, families, hidden_dimensions | none |

A missing or unparsable required reference adds one `reference_file_missing`
error (row 0) naming every folder scanned, and the dependent rule is skipped;
the summary notes which reference was absent. A reference is never silently
substituted.

## 3. RFC 4180 reader semantics

`csv.parseDelimited` is a state machine (`start` → `quoted` → `afterQuote`):

- a leading UTF-8 BOM is stripped; `\n`, `\r\n` and lone `\r` all end records;
- a field opens quotes only at a field start; inside a quoted field the
  delimiter, newlines and `""` are data, and the physical line counter
  advances so later record numbers stay true;
- after a closing quote only a delimiter or line end may follow — anything
  else is `unexpected character after a closing quote` at that record line;
- a quote inside an unquoted field is `unexpected double quote inside an
  unquoted field`;
- end of input inside a quoted field is `unterminated quoted field (no closing
  double quote before end of file)`;
- at most one syntax finding per cell (`reported` set keyed `line:field`);
- records with exactly one empty field (blank lines) are dropped; a trailing
  newline therefore does not create a record;
- no value is trimmed by the parser; rules trim the cells they compare.

The header is the first kept record; a file with no header yields an empty
table and the pipeline reports `csv_syntax`/`file has no header row`. A
header-only file parses, passes every rule, and its summary says `0 data
rows`.

## 4. Row numbers

`row` is the 1-based physical line on which the record **starts**. The header
is line 1; the first data row is line 2; a record whose quoted field spans
several lines reports its starting line. `row = 0` means a file-level problem
that belongs to no record or to the file's header (missing dataset, missing
reference, unreadable file). Column-level findings about a header (a question
column with no matching question, a missing axis column) report `row = 1`
because the header lives there.

## 5. Rules in detail

### 5.1 Csv/table shape

- `csv_syntax` reports reader findings (see section 3) and a missing header.
- `csv_column_count` reports every data row whose field count differs from the
  header's. The message says how the shift happens, because an unquoted
  delimiter inside a value is the usual cause.

### 5.2 answer_option_scoring_pairing

- For `answer_options` and `answer_matrix`: duplicate `Answer_ID` values are
  reported on the second and later occurrences; an empty id is reported too
  (but `answer_matrix` has a single table, so no cross-table half applies).
- For `answer_options`, the found `answer_scoring` table is compared both
  ways (`compareOptionAndScoringIds`): an option id with no scoring row and a
  scoring row with no option id are both errors, reported on the row of the
  table that has the extra id — always the validated file when the validated
  file is one of the two.
- For `answer_scoring`, the comparison is symmetric: the `answer_options`
  reference supplies the other set, and the report still points at rows of the
  validated file (`answer_scoring`), never at the reference.
- Both sides empty (`0` rows) disables the "missing counterpart" half so a
  header-only export does not explode into per-row noise.
- Ids are trimmed and compared exactly; case and leading zeros are preserved.

### 5.3 Denomination question and answer rules

The denominations export is a **wide matrix**: one row per denomination, and
for each question id `Q` a triple of columns `Q_Answer`, `Q_Certainty`,
`Q_Tolerance`. Question ids come from header cells ending in `_Answer`
(case-insensitive, unique, in column order).

- `denomination_question_exists` — each extracted question id must exist in
  `questions.Question_ID`. Reported at `row = 1` on the `<Q>_Answer` column,
  because the whole column is unknown, not one cell. (When `questions` is
  missing entirely this rule is skipped and `reference_file_missing` speaks.)
- `denomination_answer_text_matches_option` — for each question column, every
  non-empty cell must equal one of that question's `Answer` texts
  (`answerTextsByQuestion`, distinct, trimmed) **or** be a concatenation of
  known texts. The multi-select splitter (`splitMultiSelect`) is a
  longest-option-first recursive matcher with memoization that accepts `""`,
  `", "` or `"; "` between segments; because option texts contain commas, it
  never splits blindly — it requires every segment to be an exact option
  text. A cell longer than 2 000 characters is not split. The message names
  the cell (previewed to 80 chars) and states how many options the question
  offers, or that no options exist for that question at all.
- A question id present in `questions` with zero answer options means any
  non-empty answer fails; that is intentional — a question with no options
  cannot have a valid answer.

### 5.4 certainty_allowed / tolerance_allowed

- Allowed labels are exactly the observed exports:
  certainty ∈ {`Certain`, `Pretty Sure`, `Leaning`, `Not Sure`};
  tolerance ∈ {`Discerning`, `Charitable`, `Extremely Accepting`, `Opposed`,
  `Salvation issue`}. The trailing "etc." in the requirement resolves to the
  last two labels, which occur in the current data; they are accepted.
- Both cells blank → an unanswered matrix cell, skipped.
- Exactly one blank → the judgement is incomplete and is reported (`certainty
  is empty while Q has a tolerance`, and the converse).
- Unknown labels are reported with a suggestion: case-insensitive prefix or
  edit distance ≤ 2 (`Pretty sure` → `Did you mean "Pretty Sure"?`). Matching
  is case-sensitive on purpose, so a case error is visible rather than
  silently accepted.
- Labels are matched after trimming; internal whitespace differences fail.

### 5.5 denomination_family_known

- Column `Denomination_Family`. An empty value is an error (a denomination
  without a family breaks family filters elsewhere).
- Non-empty values must appear verbatim in `denomination_families.Family_Name`
  (trimmed). A value that matches only modulo case is still an error, and the
  message says so.
- The reference set comes from the families export's `Family_Name` column; if
  that export has no `Family_Name` header the set is empty and every non-empty
  family value fails (the missing reference kind is also reported).

### 5.6 active_description_empty

- `Is_Active` accepts `1`, `true`, `yes`, `y`, `t` (case-insensitive, trimmed)
  as active; every other value is inactive.
- Active rows with an empty or whitespace-only `Description` are errors on the
  `Description` column.

### 5.7 Axis rules

- `AXES` in `lib/schema.js` holds the twelve stored per-answer axes:
  `Theol_Cons_Lib`, `Social_Cons_Lib`, `Counter_Pro_Modern`, `Super_Nat`,
  `Cult_Sep_Eng`, `Cleric_Egal`, `Div_Hum_Agency`, `Commun_Indiv`,
  `Liturg_Spont`, `Sacram_Funct`, `Literal_Crit`, `Intellect_Exper`. Each has
  a short alias and a long-form alias so the Hidden Dimensions sheet (long
  names) and the score exports (short names) both resolve.
- `OPTIONAL_AXES` holds `Denom_Fam_Score`: validated when present, never
  required. The "13 axis columns" in the requirement are the twelve required
  plus this optional thirteenth; requiring thirteen everywhere would reject
  the per-answer matrix, which stores twelve.
- `axis_columns_missing` — each required axis is looked up by alias; a missing
  one is reported at `row = 1` on the canonical name.
- `axis_numeric` — every cell of a present axis column must be non-empty and
  either match `/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/` or be the explicit
  `N/A` sentinel (case-insensitive, surrounding whitespace ignored). `50`,
  `50.0`, `.5`, `+3` pass; `N/A` passes and means "axis not applicable";
  `50%`, `1,000`, empty fail. The seven `N/A` cells in the current answer
  matrix are deliberate: they mark the supernatural/natural axis as not
  applicable to the schism question, the seed builder omits the column rather
  than writing a zero score, and the Hidden Dimensions row records the axis as
  0 so it is excluded from scoring. Empty cells are still errors, so this
  tolerance cannot hide a missing value.
- `axis_range` — parsed value must be finite and within `0..100`, inclusive;
  `N/A` skips the range check.

## 6. Result assembly

`validate.validateFile` collects parser findings, reference errors and rule
findings, then:

- sorts by `row`, then `column`, then insertion order (stable and
  deterministic across runs);
- caps the returned list at `MAX_ERRORS = 500`, keeping the true count for the
  summary (`Showing the first <n>.`);
- `ok = errors.length === 0`.

The summary (`report.summarize`) is one paragraph: `<basename>: <kind label> —
<rows> data rows, <cols> columns, <delimiter>-separated.` Then either
`All applicable checks passed.` or `<n> errors — <rule> <count>, ...` sorted
by descending count. Then `References: <name> (<rows> rows), ...` for every
loaded reference, then `Notes: ...` with question/axis counts and any skipped
reference. The chat renderer (`report.renderReport`) prefixes `PASS —` or
`FAIL —`, then prints up to 12 findings as
`line 18, "Q5_Certainty" [certainty_allowed]: message` (or `file [rule]: ...`
for row 0), then `... N more error(s) not shown.`

## 7. Design notes worth reviewing

- **Header-based detection, not filename-based**, so exports renamed by a
  person or a spreadsheet still validate; the file name is only used to break
  ties when picking references.
- **The file is the unit of validation.** Cross-table rules load siblings of
  the file the caller named; no rule requires you to point at a folder.
- **Missing references are reported, not simulated.** A rule whose reference
  is absent is skipped and the summary says why, so a green result always
  means every applicable rule actually ran.
- **Wide matrix instead of long format.** The real v2.0 denomination export
  stores answers per question column; validation follows that shape rather
  than inventing a long-format source.
- **One error per cell violation**, not one per row: a row with a bad
  certainty and a bad tolerance yields two findings, each on its own column.
- **Suggestion without acceptance.** `Did you mean` hints help humans fix the
  data; they never turn an unknown label into a pass.
- **Hard bounds are explicit**: 64 MiB input, 500 reported errors, 2 000
  character splitter limit, 256 KiB header probe. None of them can silently
  truncate a verdict — when a bound bites, the summary or a finding says so.
- **No runtime dependency on `@deepseek-ai/dsh-tools`.** The definition helper
  is looked up in the harness first and falls back to the repository's
  `shared/tools/define-tool.js`, an API-identical mirror (parameter property
  map, per-property `required`, argument validation, `ToolArgsError`). A
  directory installed by the plugin manager is linked, and a linked plugin
  cannot resolve modules from the harness's own resolution root; the mirror
  keeps the tool loadable either way.
