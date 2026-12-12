#!/usr/bin/env python3
"""Export the D1 question tables back to the master CSVs.

The admin question editor writes the "questions" and "hidden_dimensions"
tables; the pipeline still reads data/*.csv (build_precomputed.js hashes and
parses those files, generate_sql_seed.py turns them into seed.sql). This script
is the bridge for QUESTION_MASTER.csv and Hidden Dimensions.csv. It is
stdlib-only and reads D1 through "wrangler d1 execute --json", so it uses the
same OAuth session as the sync and needs no API token.

What it guarantees:
  * QUESTION_MASTER.csv is the column-order authority: its header is read from
    the file on disk and written back untouched. The four columns D1 owns
    (Question_ID, Category_Code, Priority_Score, Full_Question) are checked
    against the column names generate_sql_seed.py actually reads (parsed out of
    that script with ast), and the other master columns are preserved cell for
    cell - they have no D1 table at all. A new question gets blank cells there.
  * Hidden Dimensions.csv keeps its header verbatim and its 12 axis columns are
    verified against generate_sql_seed.py's dim_cols map in AXIS_KEYS order, so
    a silent column reorder in the seeder fails loudly here instead.
  * every hidden-dimension row is validated by the same shared/rules/scoring.js
    rule the editor and the Worker use, through a one-shot node process;
    nothing is written when a row fails.
  * a row that did not change is written back byte for byte, because
    build_precomputed.js derives dataset_version from the file bytes: CRLF and
    no final newline are preserved.

Usage:
  python scripts/export_questions_csv.py [--dry-run] [--local]
or, from the repository root:
  npm run questions:export
"""

import ast
import csv
import io
import json
import os
import re
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API_DIR = os.path.join(ROOT, 'theocompass-api')
DATA_DIR = os.path.join(ROOT, 'data')
LABELS_JS = os.path.join(ROOT, 'shared', 'rules', 'labels.js')
SCORING_JS = os.path.join(ROOT, 'shared', 'rules', 'scoring.js')
SEED_SCRIPT = os.path.join(ROOT, 'scripts', 'generate_sql_seed.py')
CONSTANTS_TS = os.path.join(ROOT, 'frontend', 'app', 'christian-denominations', '_constants.ts')
QUESTION_FILE = 'TheoCompass (v2.0) - QUESTION_MASTER.csv'
HIDDEN_FILE = 'TheoCompass (v2.0) - Hidden Dimensions.csv'
DATABASE = 'theocompass-db'
NA = 'N/A'
HIDDEN_FIXED = ['Category', 'Question_ID', 'Question_Full_Text']
# The master columns D1 owns, and the D1 column each one comes from.
D1_COLUMNS = [
    ('Question_ID', 'id'),
    ('Category_Code', 'category_code'),
    ('Priority_Score', 'priority_score'),
    ('Full_Question', 'full_text'),
]
EXPECTED_HIDDEN_AXES = 12


class ExportError(Exception):
    pass


def die(message):
    print('questions:export: ' + message, file=sys.stderr)
    raise SystemExit(1)


# --- the single source of truth -------------------------------------------------


def read_text(path):
    with open(path, encoding='utf-8') as handle:
        return handle.read()


def axis_keys():
    """The twelve axis keys, read from shared/rules/labels.js."""
    source = read_text(LABELS_JS)
    match = re.search(r'AXIS_KEYS\s*=\s*Object\.freeze\(\[(.*?)\]', source, re.S)
    if match is None:
        raise ExportError('AXIS_KEYS not found in shared/rules/labels.js')
    keys = re.findall(r"'([A-Za-z_]+)'", match.group(1))
    if len(keys) != EXPECTED_HIDDEN_AXES:
        raise ExportError('expected 12 AXIS_KEYS, found %d' % len(keys))
    return keys


def seed_columns(variable):
    """The {csv column: db column} map declared in generate_sql_seed.py."""
    tree = ast.parse(read_text(SEED_SCRIPT))
    for node in ast.walk(tree):
        if not isinstance(node, ast.Assign) or len(node.targets) != 1:
            continue
        target = node.targets[0]
        if isinstance(target, ast.Name) and target.id == variable:
            return ast.literal_eval(node.value)
    raise ExportError('%s not found in scripts/generate_sql_seed.py' % variable)


def seed_read_names():
    """Every column name generate_sql_seed.py reads off a master-sheet row.

    The seeder merges questions with the quiz sequence, so a merged frame names
    columns "Category_Code_x" / "Category_Code_y"; canonical() strips that
    suffix again. Reading the names out of the script (instead of restating
    them here) is what makes a renamed seeder column fail here.
    """
    tree = ast.parse(read_text(SEED_SCRIPT))
    names = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Subscript) and isinstance(node.value, ast.Name):
            if node.value.id != 'row':
                continue
            slice_node = node.slice
            if isinstance(slice_node, ast.Constant) and isinstance(slice_node.value, str):
                names.add(slice_node.value)
        elif isinstance(node, ast.Compare):
            left = node.left
            if not isinstance(left, ast.Constant) or not isinstance(left.value, str):
                continue
            inside_row = any(
                isinstance(comparator, ast.Name) and comparator.id == 'row'
                for comparator in node.comparators
            )
            if inside_row and any(isinstance(op, ast.In) for op in node.ops):
                names.add(left.value)
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
            if node.func.attr != 'get' or not isinstance(node.func.value, ast.Name):
                continue
            if node.func.value.id != 'row' or not node.args:
                continue
            first = node.args[0]
            if isinstance(first, ast.Constant) and isinstance(first.value, str):
                names.add(first.value)
    if not names:
        raise ExportError('no row column reads found in scripts/generate_sql_seed.py')
    return names


def canonical(name):
    """A column name without pandas' merge suffix."""
    for suffix in ('_x', '_y'):
        if name.endswith(suffix):
            return name[:-len(suffix)]
    return name


def require_seeder_reads(header, columns, label):
    """Fail when the seeder no longer reads the columns this file carries."""
    if not header:
        raise ExportError(
            '%s is missing; the master header is the column-order authority, refusing to invent one'
            % label
        )
    readers = {canonical(name) for name in seed_read_names()}
    problems = []
    for column, d1_column in columns:
        count = header.count(column)
        if count != 1:
            problems.append('%s appears %d times in the master header (expected 1)' % (column, count))
        elif canonical(column) not in readers:
            problems.append('%s is not read by scripts/generate_sql_seed.py any more' % column)
    if problems:
        raise ExportError(
            '%s header and generate_sql_seed.py disagree: %s' % (label, '; '.join(problems))
        )


def category_labels():
    """QUIZ_CATEGORY_LABELS from the frontend, so the long names are not copied."""
    source = read_text(CONSTANTS_TS)
    match = re.search(r'QUIZ_CATEGORY_LABELS[^=]*=\s*\{(.*?)\n\};', source, re.S)
    if match is None:
        raise ExportError('QUIZ_CATEGORY_LABELS not found in _constants.ts')
    return dict(re.findall(r'([A-Z]{2,4})\s*:\s*"([^"]*)"', match.group(1)))


def axis_column_order(axis_keys, mapping):
    """The CSV column for each axis, in AXIS_KEYS order.

    The seed script's map is keyed by the canonical workbook spelling, so the
    ordering authority is AXIS_KEYS and the map only names the columns.
    """
    lookup = {canonical.lower(): csv_column for csv_column, canonical in mapping.items()}
    columns = []
    for key in axis_keys:
        column = lookup.get(key.lower())
        if column is None:
            raise ExportError('generate_sql_seed.py has no CSV column for axis %s' % key)
        columns.append(column)
    if len(columns) != len(axis_keys):
        raise ExportError('axis column order is incomplete')
    return columns


# --- D1 ------------------------------------------------------------------------


def d1_rows(sql, local=False):
    """One query result as a list of dicts.

    "wrangler dev" can hold the local SQLite file for a moment, so a busy
    database is retried instead of failing the export.
    """
    command = [
        'npx', 'wrangler', 'd1', 'execute', DATABASE,
        '--local' if local else '--remote',
        '--json', '--command', sql,
    ]
    failure = ''
    for attempt in range(3):
        result = subprocess.run(command, cwd=API_DIR, capture_output=True, text=True)
        if result.returncode == 0:
            break
        failure = result.stderr.strip() or result.stdout.strip()
        if 'database is locked' not in failure.lower() and 'SQLITE_BUSY' not in failure.upper():
            raise ExportError('wrangler d1 execute failed: ' + failure)
        time.sleep(1.5 * (attempt + 1))
    else:
        raise ExportError('wrangler d1 execute failed: ' + failure)
    text = result.stdout
    start = text.find('[')
    if start < 0:
        raise ExportError('wrangler returned no JSON: ' + text.strip()[:400])
    try:
        payload, _ = json.JSONDecoder().raw_decode(text[start:])
    except ValueError as error:
        raise ExportError('wrangler returned unparseable JSON: %s' % error)
    if not payload:
        return []
    return payload[0].get('results') or []


# --- CSV -----------------------------------------------------------------------


def read_csv(name):
    path = os.path.join(DATA_DIR, name)
    if not os.path.exists(path):
        return [], []
    with open(path, newline='', encoding='utf-8') as handle:
        rows = list(csv.reader(handle))
    if not rows:
        return [], []
    return rows[0], rows[1:]


def csv_text(value):
    """One cell: a number as the sheet writes it, or N/A for D1's NULL."""
    if value is None:
        return NA
    if isinstance(value, str):
        text = value.strip()
        return NA if text == '' or text.upper() == NA else text
    number = float(value)
    if number.is_integer():
        return str(int(number))
    return repr(number)


def sheet_text(previous, column, value):
    """A text cell, keeping the sheet's own spelling when only spacing differs."""
    text = value or ''
    if previous is not None and len(previous) > column:
        old = previous[column]
        if old.strip() == text.strip():
            return old
    return text


def file_style(name):
    """The line ending and trailing-newline habit of the file already on disk."""
    path = os.path.join(DATA_DIR, name)
    if not os.path.exists(path):
        return chr(10), False
    with open(path, 'rb') as handle:
        data = handle.read()
    newline = chr(13) + chr(10) if b"\r\n" in data else chr(10)
    return newline, data.endswith(b"\n")


def write_csv(name, header, rows):
    newline, trailing = file_style(name)
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator=newline)
    writer.writerow(header)
    writer.writerows(rows)
    text = buffer.getvalue()
    if text.endswith(newline):
        text = text[:-len(newline)]
    if trailing:
        text += newline
    path = os.path.join(DATA_DIR, name)
    with open(path, 'w', encoding='utf-8', newline='') as handle:
        handle.write(text)
    return path


def ordered_ids(existing_rows, new_ids, id_column):
    """Keep the workbook order, then append new ids in id order."""
    current = [
        row[id_column] for row in existing_rows if len(row) > id_column and row[id_column]
    ]
    seen = set(current)
    known = [value for value in current if value in new_ids]
    fresh = sorted(value for value in new_ids if value not in seen)
    return known + fresh


# --- validation ----------------------------------------------------------------

VALIDATOR_JS = """
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const payload = JSON.parse(readFileSync(0, 'utf8'));
const rule = await import(pathToFileURL(payload.module).href);
const findings = [];
let warnings = 0;
for (const entry of payload.rows) {
  const result = rule.validateScoring(entry.record, { mode: entry.mode, row: entry.index });
  warnings += result.warnings.length;
  if (!result.ok) findings.push({ index: entry.index, id: entry.id, errors: result.errors });
}
process.stdout.write(JSON.stringify({ findings, warnings }));
"""


def validate(entries):
    """Run shared/rules/scoring.js over every row; return (failures, warnings)."""
    if not entries:
        return [], 0
    payload = json.dumps({'module': SCORING_JS, 'rows': entries})
    result = subprocess.run(
        ['node', '--input-type=module', '-e', VALIDATOR_JS],
        cwd=ROOT,
        input=payload,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise ExportError('the shared rule failed to run: ' + (result.stderr.strip() or result.stdout.strip()))
    payload = json.loads(result.stdout or '{"findings": [], "warnings": 0}')
    return payload.get('findings') or [], int(payload.get('warnings') or 0)


def question_errors(rows, labels):
    """Row checks for QUESTION_MASTER, mirroring shared/rules/questions.js.

    The full shared validateQuestion also inspects the answer options and the
    three mode flags, which live in other tables/files (answer_scoring,
    QUIZ_SEQUENCE.csv) and are not part of this file; the field rules that do
    belong to this header are repeated here with the rule ids the shared module
    uses.
    """
    findings = []
    number = re.compile(r'^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$')
    for index, row in rows:
        question_id = row['id']
        errors = []
        if not str(row.get('full_text') or '').strip():
            errors.append(('Full_Question', 'question_full_text_empty', 'question full text is empty'))
        code = str(row.get('category_code') or '').strip()
        if code == '':
            errors.append(('Category_Code', 'question_category_code_known', 'category code is empty'))
        elif code not in labels:
            errors.append(
                ('Category_Code', 'question_category_code_known',
                 'category code %r is not one of the known categories' % code)
            )
        priority = row.get('priority_score')
        if priority is None or not number.match(str(priority).strip()):
            errors.append(
                ('Priority_Score', 'question_priority_numeric',
                 'priority score %r is not a number' % (priority,))
            )
        if errors:
            findings.append({'index': index, 'id': question_id, 'errors': errors})
    return findings


# --- the two exports -----------------------------------------------------------


def build_questions(local, labels):
    header, existing = read_csv(QUESTION_FILE)
    require_seeder_reads(header, D1_COLUMNS, QUESTION_FILE)
    rows = d1_rows(
        'SELECT id, category_code, priority_score, full_text '
        'FROM questions ORDER BY id',
        local,
    )
    if not rows:
        raise ExportError('D1 returned no questions rows; refusing to write an empty file')
    by_id = {str(row['id']): row for row in rows}
    previous = {row[0]: row for row in existing if row}
    order = ordered_ids(existing, set(by_id), 0)

    d1_index = {column: header.index(column) for column, _ in D1_COLUMNS}
    source = dict(D1_COLUMNS)
    out_rows = []
    findings = []
    for index, question_id in enumerate(order, start=1):
        row = by_id[question_id]
        before = previous.get(question_id)
        cells = []
        for position, column in enumerate(header):
            if column in source:
                value = row.get(source[column])
                if column == 'Question_ID':
                    cells.append(str(value))
                elif column == 'Priority_Score':
                    text = csv_text(value)
                    cells.append(sheet_text(before, d1_index[column], text))
                else:
                    cells.append(sheet_text(before, d1_index[column], str(value or '').strip()))
            elif before is not None and position < len(before):
                cells.append(before[position])
            else:
                cells.append('')
        out_rows.append(cells)
        findings.extend(question_errors([(index, row)], labels))
    return header, out_rows, findings


def build_hidden(axis_keys, dim_columns, local, labels):
    header, existing = read_csv(HIDDEN_FILE)
    if not header:
        raise ExportError(
            '%s is missing; the master header is the column-order authority, refusing to invent one'
            % HIDDEN_FILE
        )
    expected = HIDDEN_FIXED + dim_columns
    if [canonical(name) for name in header] != [canonical(name) for name in expected]:
        raise ExportError(
            '%s header does not match the column order generate_sql_seed.py reads: '
            'header %r, seeder %r' % (HIDDEN_FILE, header, expected)
        )
    rows = d1_rows(
        'SELECT h.*, q.category_code, q.full_text AS question_full_text '
        'FROM hidden_dimensions h '
        'LEFT JOIN questions q ON q.id = h.question_id',
        local,
    )
    if not rows:
        raise ExportError('D1 returned no hidden_dimensions rows; refusing to write an empty file')
    by_id = {}
    for row in rows:
        by_id[str(row['question_id'])] = row
    previous = {row[1]: row for row in existing if len(row) > 1}
    order = ordered_ids(existing, set(by_id), 1)

    out_rows = []
    entries = []
    na_axes = 0
    for index, question_id in enumerate(order, start=1):
        row = by_id[question_id]
        code = str(row.get('category_code') or '')
        if code not in labels:
            raise ExportError(
                'question %s has category_code %r with no long name in QUIZ_CATEGORY_LABELS'
                % (question_id, code)
            )
        values = {axis: row.get(axis.lower()) for axis in axis_keys}
        vector = [csv_text(values[axis]) for axis in axis_keys]
        na_axes += vector.count(NA)
        out_rows.append([
            labels[code],
            question_id,
            sheet_text(previous.get(question_id), 2, row.get('question_full_text')),
        ] + vector)
        entries.append({
            'index': index,
            'id': question_id,
            'mode': 'hidden',
            'record': {'question_id': question_id, 'axes': {
                axis: (None if csv_text(values[axis]) == NA else values[axis]) for axis in axis_keys
            }},
        })
    return header, out_rows, entries, na_axes


# --- reporting -----------------------------------------------------------------


def drift(name, header, rows, key_column, label):
    """How the new file differs from the one on disk, by row id."""
    old_header, old_rows = read_csv(name)
    if not old_header:
        return '0 added, 0 removed, 0 changed (no previous file)'
    old = {row[key_column]: row for row in old_rows if len(row) > key_column}
    new = {row[key_column]: row for row in rows if len(row) > key_column}
    added = sorted(set(new) - set(old))
    removed = sorted(set(old) - set(new))
    changed = sorted(key for key in set(old) & set(new) if old[key] != new[key])
    parts = ['%d added' % len(added), '%d removed' % len(removed), '%d changed' % len(changed)]
    if changed:
        sample = changed[0]
        before = old[sample]
        after = new[sample]
        diff = [
            (header[i] if i < len(header) else str(i), before[i], after[i])
            for i in range(min(len(before), len(after)))
            if before[i] != after[i]
        ]
        parts.append('first change %s: %s' % (
            sample,
            ', '.join('%s %s -> %s' % (column, old_value, new_value) for column, old_value, new_value in diff[:6]),
        ))
    if added:
        parts.append('added ' + ', '.join(added[:6]))
    if removed:
        parts.append('removed ' + ', '.join(removed[:6]))
    return '; '.join(parts)


def main(argv):
    dry_run = '--dry-run' in argv
    local = '--local' in argv
    keys = axis_keys()
    dim_columns = axis_column_order(keys, seed_columns('dim_cols'))
    labels = category_labels()

    try:
        question_header, question_rows, question_findings = build_questions(local, labels)
        hidden_header, hidden_rows, hidden_entries, hidden_na = build_hidden(keys, dim_columns, local, labels)
    except ExportError as error:
        die(str(error))

    findings, warnings = validate(hidden_entries)
    if question_findings or findings:
        for finding in question_findings:
            for column, rule, message in finding['errors']:
                print(
                    'questions row %d (%s) column %s: %s [%s]'
                    % (finding['index'], finding['id'], column, message, rule),
                    file=sys.stderr,
                )
        for finding in findings:
            for error in finding['errors']:
                print(
                    'hidden dimensions row %d (%s) column %s: %s'
                    % (finding['index'], finding['id'], error.get('column'), error.get('message')),
                    file=sys.stderr,
                )
        raise SystemExit(
            'refusing to write: %d question row(s) and %d hidden-dimension row(s) failed validation'
            % (len(question_findings), len(findings))
        )

    # Measure the drift before the write, or the comparison would be against the
    # file this run just produced.
    question_drift = drift(QUESTION_FILE, question_header, question_rows, 0, 'questions')
    hidden_drift = drift(HIDDEN_FILE, hidden_header, hidden_rows, 1, 'hidden dimensions')

    if dry_run:
        print('dry run: no files written')
    else:
        write_csv(QUESTION_FILE, question_header, question_rows)
        write_csv(HIDDEN_FILE, hidden_header, hidden_rows)

    print('questions: %d rows, %d columns' % (len(question_rows), len(question_header)))
    print('  drift: ' + question_drift)
    print('hidden dimensions: %d rows, %d columns, %d N/A axes'
          % (len(hidden_rows), len(hidden_header), hidden_na))
    print('  drift: ' + hidden_drift)
    if warnings:
        print('warnings: %d (all-zero vectors; not blocking)' % warnings)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
