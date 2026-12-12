#!/usr/bin/env python3
"""Export the D1 scoring tables back to the master CSVs.

The admin scoring editor is the authoritative surface for the 12-axis vectors,
but the pipeline still reads data/*.csv: build_precomputed.js hashes and parses
those files and generate_sql_seed.py turns them into seed.sql. This script is
the bridge. It is stdlib-only and reads D1 through "wrangler d1 execute
--remote --json", so it uses the same OAuth session as the sync and needs no API
token.

What it guarantees:
  * the axis list is taken from shared/rules/labels.js (AXIS_KEYS), and the CSV
    column order from generate_sql_seed.py's score_cols / dim_cols maps, with a
    loud failure if the two disagree;
  * every row is validated by the same shared/rules/scoring.js rule the editor
    and the Worker use, through a one-shot node process; nothing is written when
    a row fails;
  * a row that did not change is written back byte-for-byte, because
    build_precomputed.js derives dataset_version from the file bytes;
  * D1's NULL is written as N/A, the marker the master CSV already uses for the
    seven CHR_19 super_nat cells.

Usage:
  python scripts/export_scoring_csv.py [--dry-run] [--local]
or, from the repository root:
  npm run scoring:export
"""

import ast
import csv
import io
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API_DIR = os.path.join(ROOT, 'theocompass-api')
DATA_DIR = os.path.join(ROOT, 'data')
LABELS_JS = os.path.join(ROOT, 'shared', 'rules', 'labels.js')
SCORING_JS = os.path.join(ROOT, 'shared', 'rules', 'scoring.js')
SEED_SCRIPT = os.path.join(ROOT, 'scripts', 'generate_sql_seed.py')
CONSTANTS_TS = os.path.join(ROOT, 'frontend', 'app', 'christian-denominations', '_constants.ts')
SCORING_FILE = 'TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv'
HIDDEN_FILE = 'TheoCompass (v2.0) - Hidden Dimensions.csv'
DATABASE = 'theocompass-db'
NA = 'N/A'


class ExportError(Exception):
    pass


def die(message):
    print('scoring:export: ' + message, file=sys.stderr)
    raise SystemExit(1)


# --- the single source of truth -------------------------------------------------


def axis_keys():
    """The twelve axis keys, read from shared/rules/labels.js."""
    source = read_text(LABELS_JS)
    match = re.search(r'AXIS_KEYS\s*=\s*Object\.freeze\(\[(.*?)\]', source, re.S)
    if match is None:
        raise ExportError('AXIS_KEYS not found in shared/rules/labels.js')
    keys = re.findall(r"'([A-Za-z_]+)'", match.group(1))
    if len(keys) != 12:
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


def category_labels():
    """QUIZ_CATEGORY_LABELS from the frontend, so the long names are not copied."""
    source = read_text(CONSTANTS_TS)
    match = re.search(r'QUIZ_CATEGORY_LABELS[^=]*=\s*\{(.*?)\n\};', source, re.S)
    if match is None:
        raise ExportError('QUIZ_CATEGORY_LABELS not found in _constants.ts')
    return dict(re.findall(r'([A-Z]{2,4})\s*:\s*"([^"]*)"', match.group(1)))


def read_text(path):
    with open(path, encoding='utf-8') as handle:
        return handle.read()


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
    result = subprocess.run(
        [
            'npx', 'wrangler', 'd1', 'execute', DATABASE,
            '--local' if local else '--remote',
            '--json', '--command', sql,
        ],
        cwd=API_DIR,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise ExportError('wrangler d1 execute failed: ' + (result.stderr.strip() or result.stdout.strip()))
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
    """A text cell, keeping the sheet's own spelling when only spacing differs.

    A few master-sheet cells carry a stray leading space. The workbook is the
    authority for text that did not change, and build_precomputed.js hashes the
    file bytes, so an unchanged export has to reproduce those cells exactly.
    """
    text = value or ''
    if previous is not None and len(previous) > column:
        old = previous[column]
        if old.strip() == text.strip():
            return old
    return text


def file_style(name):
    """The line ending and trailing-newline habit of the file already on disk.

    The master exports are CRLF and have no final newline; a rebuilt file has to
    match, because build_precomputed.js hashes the bytes.
    """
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
    """Keep the workbook order, then append new ids in id order.

    The master sheets are in question-master order, not alphabetical, and the
    dataset version hashes the file bytes, so re-sorting here would make an
    unchanged export look like a data change.
    """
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
    """Run shared/rules/scoring.js over every row; return (failures, warning count)."""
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


# --- the two exports -----------------------------------------------------------


def build_scoring(axis_keys, score_columns, local=False):
    header, existing = read_csv(SCORING_FILE)
    rows = d1_rows(
        'SELECT a.id AS answer_id, a.question_id, a.answer_text, a.theological_label, '
        'a.description, q.full_text AS question_full_text, s.* '
        'FROM answer_options a '
        'LEFT JOIN answer_scoring s ON s.answer_id = a.id '
        'LEFT JOIN questions q ON q.id = a.question_id '
        'ORDER BY a.id',
        local,
    )
    if not rows:
        raise ExportError('D1 returned no answer_options rows; refusing to write an empty file')
    by_id = {}
    for row in rows:
        by_id[str(row['answer_id'])] = row

    previous = {row[0]: row for row in existing if row}
    order = ordered_ids(existing, set(by_id), 0)
    out_rows = []
    entries = []
    na_axes = 0
    for index, answer_id in enumerate(order, start=1):
        row = by_id[answer_id]
        values = {axis: row.get(axis.lower()) for axis in axis_keys}
        vector = [csv_text(values[axis]) for axis in axis_keys]
        na_axes += vector.count(NA)
        before = previous.get(answer_id)
        out_rows.append([
            answer_id,
            row.get('question_id') or '',
            sheet_text(before, 2, row.get('question_full_text')),
            sheet_text(before, 3, row.get('answer_text')),
            sheet_text(before, 4, row.get('description')),
            sheet_text(before, 5, row.get('theological_label')),
        ] + vector)
        entries.append({
            'index': index,
            'id': answer_id,
            'mode': 'answer',
            'record': {'answer_id': answer_id, 'axes': {
                axis: (None if csv_text(values[axis]) == NA else values[axis]) for axis in axis_keys
            }},
        })
    header = build_header(
        ['Answer_ID', 'Question_ID', 'Question_Full_Text', 'Answer', 'Full_Description', 'Theological_Label'],
        score_columns,
    )
    return header, out_rows, entries, na_axes


def build_hidden(axis_keys, dim_columns, local=False):
    header, existing = read_csv(HIDDEN_FILE)
    rows = d1_rows(
        'SELECT h.*, q.full_text AS question_full_text, q.category_code AS category_code '
        'FROM hidden_dimensions h '
        'LEFT JOIN questions q ON q.id = h.question_id '
        'ORDER BY h.question_id',
        local,
    )
    if not rows:
        raise ExportError('D1 returned no hidden_dimensions rows; refusing to write an empty file')
    labels = category_labels()
    by_id = {}
    for row in rows:
        by_id[str(row['question_id'])] = row
    if existing and not by_id:
        raise ExportError('the hidden dimensions file has rows but D1 has none')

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
    header = build_header(['Category', 'Question_ID', 'Question_Full_Text'], dim_columns)
    return header, out_rows, entries, na_axes


def build_header(fixed, axis_columns):
    return fixed + axis_columns


# --- reporting -----------------------------------------------------------------


def drift(name, header, rows):
    """How the new file differs from the one on disk, by row id."""
    old_header, old_rows = read_csv(name)
    if not old_header:
        return '0 added, 0 removed, 0 changed (no previous file)'
    old = {row[0] if name == SCORING_FILE else row[1]: row for row in old_rows if row}
    new = {row[0] if name == SCORING_FILE else row[1]: row for row in rows if row}
    added = sorted(set(new) - set(old))
    removed = sorted(set(old) - set(new))
    changed = sorted(key for key in set(old) & set(new) if old[key] != new[key])
    parts = ['%d added' % len(added), '%d removed' % len(removed), '%d changed' % len(changed)]
    if changed:
        sample = changed[0]
        diff = [
            (header[i] if i < len(header) else str(i), old[sample][i], new[sample][i])
            for i in range(min(len(old[sample]), len(new[sample])))
            if old[sample][i] != new[sample][i]
        ]
        parts.append('first change %s: %s' % (
            sample,
            ', '.join('%s %s -> %s' % (column, before, after) for column, before, after in diff[:6]),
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
    score_columns = axis_column_order(keys, seed_columns('score_cols'))
    dim_columns = axis_column_order(keys, seed_columns('dim_cols'))

    scoring_header, scoring_rows, scoring_entries, scoring_na = build_scoring(keys, score_columns, local)
    hidden_header, hidden_rows, hidden_entries, hidden_na = build_hidden(keys, dim_columns, local)

    findings, warnings = validate(scoring_entries + hidden_entries)
    if findings:
        for finding in findings:
            for error in finding['errors']:
                print(
                    '%s row %d (%s) axis %s: %s'
                    % (finding['mode'], finding['index'], finding['id'], error.get('column'), error.get('message')),
                    file=sys.stderr,
                )
        raise SystemExit('refusing to write: %d row(s) failed validateScoring' % len(findings))

    # Measure the drift before the write, or the comparison would be against the
    # file this run just produced.
    scoring_drift = drift(SCORING_FILE, scoring_header, scoring_rows)
    hidden_drift = drift(HIDDEN_FILE, hidden_header, hidden_rows)

    if dry_run:
        print('dry run: no files written')
    else:
        write_csv(SCORING_FILE, scoring_header, scoring_rows)
        write_csv(HIDDEN_FILE, hidden_header, hidden_rows)

    print('answer scoring: %d rows, %d N/A axes' % (len(scoring_rows), scoring_na))
    print('  drift: ' + scoring_drift)
    print('hidden dimensions: %d rows, %d N/A axes' % (len(hidden_rows), hidden_na))
    print('  drift: ' + hidden_drift)
    if warnings:
        print('warnings: %d (all-zero vectors; not blocking)' % warnings)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
