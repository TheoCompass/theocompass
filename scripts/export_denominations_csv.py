#!/usr/bin/env python3
"""Export the D1 denomination tables back to the master TSV/CSV.

The admin denomination editor writes the "denominations", "denomination_answers"
and "denomination_selected_options" tables; the pipeline still reads
data/*.tsv and data/*.csv (build_precomputed.js hashes and parses those files,
generate_sql_seed.py turns them into seed.sql). This script is the bridge. It is
stdlib-only and reads D1 through "wrangler d1 execute --json", so it uses the
same OAuth session as the sync and needs no API token.

What it guarantees:
  * the previous header stays the column-order authority. The ten record
    columns keep their place, the existing question triplets keep theirs, and
    only questions that do not have a triplet yet are appended, ordered by
    questions.display_order_quick and then id.
  * the answer cell is rebuilt from the selected answer_option ids (migration
    0010: answer_option_ids JSON array, else answer_option_id), falling back to
    the stored answer_text on a database that predates it. Several answers are
    joined with " | ", which is the separator generate_sql_seed.py splits on.
  * a cell whose selection did not change keeps the master file's own spelling,
    so an unchanged export is byte-identical: the legacy multi-select cells are
    joined with ", " and a couple of cells carry stray spaces. This is decided
    by the shared matcher in shared/rules/answers.js (through one node process),
    not by a second implementation of the matching rules.
  * Founded_Century and Major_Proponents have no D1 column and are preserved
    cell for cell; Est_Members_Global is the sheet's text and is preserved
    whenever the seeder's own parse_members() would read the same number.
  * a certainty/tolerance pair on a question whose answer is empty is also
    file-only: the seeder writes no denomination_answers row when the answer is
    blank, so those cells are kept from the master file instead of deleted.
  * every row is validated before anything is written: every answer segment has
    to resolve to an answer_options row of that question, and certainty /
    tolerance have to be in CERTAINTY_LABELS / TOLERANCE_LABELS
    (shared/rules/labels.js). A failure prints row and column and exits non-zero
    without touching data/.

Usage:
  python scripts/export_denominations_csv.py [--dry-run] [--local]
or, from the repository root:
  npm run denominations:export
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
ANSWERS_JS = os.path.join(ROOT, 'shared', 'rules', 'answers.js')
SEED_SCRIPT = os.path.join(ROOT, 'scripts', 'generate_sql_seed.py')
TSV_FILE = 'TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv'
FAMILY_FILE = 'TheoCompass (v2.0) - FAMILIES.csv'
DATABASE = 'theocompass-db'
NA = 'N/A'
RECORD_COLUMNS = [
    'Denomination_ID',
    'Denomination_Name',
    'Denomination_Family',
    'Founded_Year',
    'Founded_Century',
    'Region_Origin',
    'Is_Active',
    'Est_Members_Global',
    'Description',
    'Major_Proponents',
]
ACTIVE_TRUE = ('TRUE', 'YES', '1')
MULTI_JOIN = ' | '
FAMILY_COLUMNS = [
    'Family_ID',
    'Family_Name',
    'Founded_Century',
    'Region_Origin',
    'Est_Members_Global',
    'Description',
]
FAMILY_SOURCE = {
    'Family_Name': 'family_name',
    'Founded_Century': 'century',
    'Region_Origin': 'region_origin',
    'Est_Members_Global': 'approx_members',
    'Description': 'description',
}
# D1 does not have these columns; the master file owns them.
PRESERVED_COLUMNS = ('Founded_Century', 'Major_Proponents')


class ExportError(Exception):
    pass


def die(message):
    print('denominations:export: ' + message, file=sys.stderr)
    raise SystemExit(1)


# --- the single source of truth -------------------------------------------------


def read_text(path):
    with open(path, encoding='utf-8') as handle:
        return handle.read()


class _PandasStub:
    """Just enough pandas for parse_members: isna()."""

    @staticmethod
    def isna(value):
        if value is None:
            return True
        return isinstance(value, float) and value != value


def seed_node(name):
    """One top-level definition out of generate_sql_seed.py.

    parse_members() is the seeder's own reading of Est_Members_Global; reusing
    the function instead of restating its rules keeps the export honest when the
    sheet says "~1.3 Billion" and D1 holds 1300000000.0.
    """
    tree = ast.parse(read_text(SEED_SCRIPT))
    for node in tree.body:
        if isinstance(node, ast.FunctionDef) and node.name == name:
            module = ast.Module(body=[node], type_ignores=[])
            namespace = {'re': re, 'pd': _PandasStub()}
            exec(compile(module, SEED_SCRIPT, 'exec'), namespace)
            return namespace[name]
    raise ExportError('%s not found in scripts/generate_sql_seed.py' % name)


def seed_read_names():
    """Every column name generate_sql_seed.py reads off a master-sheet row."""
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
    for suffix in ('_x', '_y'):
        if name.endswith(suffix):
            return name[:-len(suffix)]
    return name


# --- the master files ----------------------------------------------------------


def file_style(name):
    """The line ending and trailing-newline habit of the file already on disk."""
    path = os.path.join(DATA_DIR, name)
    if not os.path.exists(path):
        return chr(10), False
    with open(path, 'rb') as handle:
        data = handle.read()
    newline = chr(13) + chr(10) if b"\r\n" in data else chr(10)
    return newline, data.endswith(b"\n")


def read_tsv(name):
    """The master TSV as header + rows.

    The file has no quoted fields: a handful of answer cells contain a literal
    double quote mid-field (The "Beloved Disciple", John). Splitting on tabs is
    what the sheet itself does, so a row split that does not match the header
    width is an error rather than something to guess around.
    """
    path = os.path.join(DATA_DIR, name)
    if not os.path.exists(path):
        return [], []
    with open(path, 'rb') as handle:
        text = handle.read().decode('utf-8')
    newline = chr(13) + chr(10) if chr(13) + chr(10) in text else chr(10)
    if text.endswith(newline):
        text = text[:-len(newline)]
    if text == '':
        return [], []
    lines = text.split(newline)
    header = lines[0].split('\t')
    rows = []
    for number, line in enumerate(lines[1:], start=2):
        cells = line.split('\t')
        if len(cells) != len(header):
            raise ExportError(
                '%s line %d has %d cells but the header has %d'
                % (name, number, len(cells), len(header))
            )
        rows.append(cells)
    return header, rows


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
    text = '' if value is None else str(value).strip()
    if previous is not None and len(previous) > column:
        old = previous[column]
        if old.strip() == text.strip():
            return old
    return text


def tsv_cell(value):
    """One TSV cell, written verbatim unless it needs quoting."""
    text = '' if value is None else str(value)
    if '\t' in text or '\n' in text or '\r' in text or text.startswith('"'):
        return '"' + text.replace('"', '""') + '"'
    return text


def write_tsv(name, header, rows):
    newline, trailing = file_style(name)
    lines = ['\t'.join(tsv_cell(cell) for cell in header)]
    for row in rows:
        if len(row) != len(header):
            raise ExportError(
                'row %r has %d cells but the header has %d' % (row[0], len(row), len(header))
            )
        lines.append('\t'.join(tsv_cell(cell) for cell in row))
    text = newline.join(lines)
    if trailing:
        text += newline
    path = os.path.join(DATA_DIR, name)
    with open(path, 'w', encoding='utf-8', newline='') as handle:
        handle.write(text)
    return path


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
    """Keep the file's order, then append new ids in id order."""
    current = [
        row[id_column] for row in existing_rows if len(row) > id_column and row[id_column]
    ]
    seen = set(current)
    known = [value for value in current if value in new_ids]
    fresh = sorted(value for value in new_ids if value not in seen)
    return known + fresh


def split_header(header):
    """The previous header as (record columns, question triplets, extra columns).

    The header is authoritative; this only classifies it. A trailing leftover
    column (this export carries a stray "Column 107") is kept positionally.
    """
    record = []
    index = 0
    while index < len(header) and header[index] in RECORD_COLUMNS and header[index] not in record:
        record.append(header[index])
        index += 1
    missing = [column for column in RECORD_COLUMNS if column not in record]
    if missing:
        raise ExportError(
            '%s is missing the record column(s) %s; the master header is the column-order '
            'authority, refusing to invent one' % (TSV_FILE, ', '.join(missing))
        )
    if header[0] != 'Denomination_ID':
        raise ExportError('%s must start with Denomination_ID, found %r' % (TSV_FILE, header[0]))
    triplets = []
    extras = []
    while index < len(header):
        column = header[index]
        if not column.endswith('_Answer'):
            extras = header[index:]
            break
        question_id = column[:-len('_Answer')]
        if (
            index + 2 >= len(header)
            or header[index + 1] != question_id + '_Certainty'
            or header[index + 2] != question_id + '_Tolerance'
        ):
            extras = header[index:]
            break
        if question_id in triplets:
            raise ExportError('%s has two triplet blocks for %s' % (TSV_FILE, question_id))
        triplets.append(question_id)
        index += 3
    readers = {canonical(name) for name in seed_read_names()}
    problems = []
    for column in record:
        if column not in PRESERVED_COLUMNS and canonical(column) not in readers:
            problems.append('%s is not read by scripts/generate_sql_seed.py any more' % column)
    extra_readers = [column for column in extras if canonical(column) in readers]
    if extra_readers:
        problems.append(
            'the seeder reads %s, which sits past the last question triplet'
            % ', '.join(extra_readers)
        )
    if problems:
        raise ExportError(
            '%s header and generate_sql_seed.py disagree: %s' % (TSV_FILE, '; '.join(problems))
        )
    return record, triplets, extras


def split_row(row, record_count, triplets, extra_count):
    """One master row as (record cells, {question: (answer, certainty, tolerance)}, extras)."""
    record = row[:record_count]
    values = {}
    offset = record_count
    for question_id in triplets:
        if offset + 2 >= len(row):
            values[question_id] = ('', '', '')
            continue
        values[question_id] = (row[offset], row[offset + 1], row[offset + 2])
        offset += 3
    extras = row[offset:offset + extra_count] if extra_count else []
    return record, values, extras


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


def table_columns(table, local):
    """The column names of a table, so migration 0010 is read defensively."""
    rows = d1_rows('PRAGMA table_info(%s)' % table, local)
    return {str(row.get('name')) for row in rows}


# --- validation ----------------------------------------------------------------

RESOLVER_JS = """
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const payload = JSON.parse(readFileSync(0, 'utf8'));
const rule = await import(pathToFileURL(payload.module).href);
const ids = payload.cells.map((cell) => {
  const options = payload.options[cell.question_id] || [];
  return rule.selectedOptionIds({ answer_text: cell.answer_text }, { options });
});
process.stdout.write(JSON.stringify({ ids }));
"""

VALIDATOR_JS = """
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const payload = JSON.parse(readFileSync(0, 'utf8'));
const answers = await import(pathToFileURL(payload.answersModule).href);
const labels = await import(pathToFileURL(payload.labelsModule).href);
const findings = [];
for (const entry of payload.rows) {
  const errors = [];
  const options = payload.options[entry.question_id] || [];
  const cell = entry.answer;
  if (cell !== '') {
    const segments = cell.includes('|')
      ? cell.split('|').map((part) => part.trim()).filter((part) => part !== '')
      : [cell];
    for (const segment of segments) {
      const ids = answers.selectedOptionIds({ answer_text: segment }, { options });
      if (ids.length === 0) {
        const problem = answers.answerTextError(entry.question_id, segment, options);
        if (problem) {
          errors.push({
            column: entry.question_id + '_Answer',
            rule: problem.rule,
            message: problem.message,
          });
        }
      }
    }
  }
  for (const finding of labels.judgementErrors(entry.question_id, entry.certainty, entry.tolerance)) {
    errors.push({
      column: entry.question_id + '_' + finding.suffix,
      rule: finding.rule,
      message: finding.message,
    });
  }
  if (errors.length) findings.push({ index: entry.index, id: entry.id, errors });
}
process.stdout.write(JSON.stringify({ findings }));
"""


def run_node(script, payload):
    result = subprocess.run(
        ['node', '--input-type=module', '-e', script],
        cwd=ROOT,
        input=json.dumps(payload),
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise ExportError(
            'the shared rule failed to run: ' + (result.stderr.strip() or result.stdout.strip())
        )
    return json.loads(result.stdout or '{}')


def resolve_previous(cells, options):
    """The answer_option ids each master-sheet cell selects, in cell order."""
    if not cells:
        return []
    payload = {'module': ANSWERS_JS, 'options': options, 'cells': cells}
    return run_node(RESOLVER_JS, payload).get('ids') or []


def validate_rows(entries, options):
    if not entries:
        return []
    payload = {
        'answersModule': ANSWERS_JS,
        'labelsModule': LABELS_JS,
        'options': options,
        'rows': entries,
    }
    return run_node(VALIDATOR_JS, payload).get('findings') or []


# --- the two exports -----------------------------------------------------------


def question_order(local):
    """Every question id with its display_order_quick, plus the triplet sort key."""
    rows = d1_rows('SELECT id, display_order_quick FROM questions', local)
    if not rows:
        raise ExportError('D1 returned no questions rows; refusing to guess the triplet order')

    def key(row):
        order = row.get('display_order_quick')
        empty = order is None
        return (empty, order if order is not None else 0, str(row.get('id')))

    return {str(row['id']): row for row in rows}, key


def build_denominations(local):
    header, existing = read_tsv(TSV_FILE)
    if not header:
        raise ExportError(
            '%s is missing; the master header is the column-order authority, refusing to invent one'
            % TSV_FILE
        )
    record_columns, triplets, extras = split_header(header)
    index = {column: position for position, column in enumerate(header)}
    record_count = len(record_columns)

    selection_columns = table_columns('denomination_selected_options', local)
    has_many = 'answer_option_ids' in selection_columns
    has_single = 'answer_option_id' in selection_columns

    denominations = d1_rows(
        'SELECT id, name, family, founded_year, region_origin, description, '
        'is_active, est_members_global FROM denominations ORDER BY id',
        local,
    )
    if not denominations:
        raise ExportError('D1 returned no denominations rows; refusing to write an empty file')
    answers = d1_rows('SELECT * FROM denomination_answers', local)
    selections = d1_rows(
        'SELECT * FROM denomination_selected_options ORDER BY denomination_id, question_id, rowid',
        local,
    )
    option_rows = d1_rows('SELECT id, question_id, answer_text FROM answer_options ORDER BY id', local)
    if not option_rows:
        raise ExportError('D1 returned no answer_options rows; refusing to write an empty file')

    by_id = {str(row['id']): row for row in denominations}
    questions, question_key = question_order(local)

    option_text = {str(row['id']): (row.get('answer_text') or '') for row in option_rows}
    options = {}
    for row in option_rows:
        options.setdefault(str(row['question_id']), []).append(
            {'id': str(row['id']), 'answer_text': row.get('answer_text') or ''}
        )

    answer_rows = {}
    for row in answers:
        answer_rows[(str(row['denomination_id']), str(row['question_id']))] = row
    selection_rows = {}
    for row in selections:
        pair = (str(row['denomination_id']), str(row['question_id']))
        selection_rows.setdefault(pair, []).append(row)

    # New triplet blocks: questions with a stored answer that have no block yet.
    active = {pair[1] for pair in list(answer_rows) + list(selection_rows)}
    new_triplets = sorted(
        (question_id for question_id in active if question_id not in triplets),
        key=lambda question_id: question_key(
            questions.get(question_id, {'id': question_id, 'display_order_quick': None})
        ),
    )
    triplet_order = triplets + new_triplets

    previous = {row[0]: row for row in existing}
    previous_values = {}
    for row in existing:
        previous_values[row[0]] = split_row(row, record_count, triplets, len(extras))[1]
    order = ordered_ids(existing, set(by_id), 0)

    unresolved = []
    selection_ids = {}
    selection_text = {}
    for pair, stored in selection_rows.items():
        ids = []
        texts = []
        for row in stored:
            row_ids = []
            if has_many and row.get('answer_option_ids'):
                raw = str(row['answer_option_ids']).strip()
                try:
                    parsed = json.loads(raw)
                except ValueError:
                    unresolved.append((pair, 'answer_option_ids %r is not JSON' % raw))
                    parsed = []
                if isinstance(parsed, list):
                    row_ids = [str(value) for value in parsed]
            if not row_ids and has_single and row.get('answer_option_id'):
                row_ids = [str(row['answer_option_id'])]
            if row_ids:
                for option_id in row_ids:
                    if option_id not in option_text:
                        unresolved.append(
                            (pair, 'answer_option_id %r is not an answer_options row' % option_id)
                        )
                        continue
                    if option_id not in ids:
                        ids.append(option_id)
            elif row.get('answer_text'):
                text = str(row['answer_text'])
                if text not in texts:
                    texts.append(text)
        selection_ids[pair] = ids
        selection_text[pair] = texts

    resolved_previous = {}
    pending = []
    for denomination_id, values in previous_values.items():
        for question_id in triplets:
            cell = values.get(question_id, ('', '', ''))[0]
            if cell != '':
                pending.append({
                    'question_id': question_id,
                    'answer_text': cell,
                    'key': [denomination_id, question_id],
                })
    for entry, resolved in zip(pending, resolve_previous(pending, options)):
        resolved_previous[tuple(entry['key'])] = [str(value) for value in resolved]

    def answer_cell(denomination_id, question_id):
        previous_cell = previous_values.get(
            denomination_id, {}
        ).get(question_id, ('', '', ''))[0]
        pair = (denomination_id, question_id)
        ids = selection_ids.get(pair, [])
        texts = selection_text.get(pair, [])
        if ids:
            if previous_cell != '' and resolved_previous.get(pair) == ids:
                return previous_cell
            return MULTI_JOIN.join(option_text[option_id] for option_id in ids)
        if texts:
            if previous_cell != '' and previous_cell.strip() == texts[0].strip():
                return previous_cell
            return MULTI_JOIN.join(texts)
        return ''

    marker = seed_node('parse_members')
    orphans = 0
    out_rows = []
    for denomination_id in order:
        row = by_id[denomination_id]
        before = previous.get(denomination_id)
        cells = []
        for column in record_columns:
            position = index[column]
            if column == 'Denomination_ID':
                cells.append(denomination_id)
            elif column == 'Denomination_Name':
                cells.append(sheet_text(before, position, row.get('name')))
            elif column == 'Denomination_Family':
                cells.append(sheet_text(before, position, row.get('family')))
            elif column == 'Founded_Year':
                cells.append(sheet_text(before, position, row.get('founded_year')))
            elif column == 'Region_Origin':
                cells.append(sheet_text(before, position, row.get('region_origin')))
            elif column == 'Description':
                cells.append(sheet_text(before, position, row.get('description')))
            elif column == 'Is_Active':
                active = int(row.get('is_active') or 0) == 1
                old = before[position] if before is not None and len(before) > position else ''
                if old.strip() != '' and (old.strip().upper() in ACTIVE_TRUE) == active:
                    cells.append(old)
                else:
                    cells.append('TRUE' if active else 'FALSE')
            elif column == 'Est_Members_Global':
                old = before[position] if before is not None and len(before) > position else ''
                value = row.get('est_members_global')
                if marker(old) == marker(value):
                    cells.append(old)
                else:
                    cells.append(csv_text(value))
            else:
                cells.append(before[position] if before is not None and len(before) > position else '')
        for question_id in triplet_order:
            pair = (denomination_id, question_id)
            answered_row = answer_rows.get(pair)
            old = previous_values.get(denomination_id, {}).get(question_id, ('', '', ''))
            if answered_row is not None:
                certainty = keep(old[1], str(answered_row.get('certainty') or ''))
                tolerance = keep(old[2], str(answered_row.get('tolerance') or ''))
            else:
                # The seeder writes no denomination_answers row for a question with
                # an empty answer, so a master cell that still carries a judgement
                # there has no D1 counterpart to come from: keep the sheet's own
                # cell rather than deleting it on the first export.
                certainty = old[1]
                tolerance = old[2]
                if old[1] or old[2]:
                    orphans += 1
            cells.append(answer_cell(denomination_id, question_id))
            cells.append(certainty)
            cells.append(tolerance)
        for offset in range(len(extras)):
            old_position = record_count + 3 * len(triplets) + offset
            cells.append(before[old_position] if before is not None and len(before) > old_position else '')
        out_rows.append(cells)

    new_header = record_columns + [
        column for question_id in triplet_order for column in (
            question_id + '_Answer', question_id + '_Certainty', question_id + '_Tolerance'
        )
    ] + extras
    position = {column: offset for offset, column in enumerate(new_header)}

    entries = []
    for number, row in enumerate(out_rows, start=1):
        denomination_id = row[0]
        for question_id in triplet_order:
            offset = position[question_id + '_Answer']
            entries.append({
                'index': number,
                'id': denomination_id,
                'question_id': question_id,
                'answer': row[offset],
                'certainty': row[offset + 1],
                'tolerance': row[offset + 2],
            })
    findings = validate_rows(entries, options)
    for pair, message in unresolved:
        findings.append({
            'index': order.index(pair[0]) + 1 if pair[0] in order else 0,
            'id': pair[0],
            'errors': [{
                'column': pair[1] + '_Answer',
                'rule': 'denomination_answer_option_known',
                'message': message,
            }],
        })
    if orphans:
        print(
            'note: %d certainty/tolerance cell pair(s) have no answer in D1 and were kept '
            'from %s (the seeder writes no row for an empty answer)' % (orphans, TSV_FILE)
        )
    return new_header, out_rows, findings, triplet_order


def keep(previous, value):
    """Keep the sheet's spelling of a cell that did not change."""
    text = '' if value is None else str(value)
    if previous != '' and previous.strip() == text.strip():
        return previous
    return text


def build_families(local):
    header, existing = read_csv(FAMILY_FILE)
    if not header:
        raise ExportError(
            '%s is missing; the master header is the column-order authority, refusing to invent one'
            % FAMILY_FILE
        )
    missing = [column for column in FAMILY_COLUMNS if column not in header]
    if missing:
        raise ExportError(
            '%s is missing the column(s) %s; refusing to invent a header'
            % (FAMILY_FILE, ', '.join(missing))
        )
    rows = d1_rows(
        'SELECT family_name, century, region_origin, approx_members, description '
        'FROM denomination_families ORDER BY family_name',
        local,
    )
    if not rows:
        raise ExportError('D1 returned no denomination_families rows; refusing to write an empty file')
    by_name = {str(row['family_name']): row for row in rows}
    previous = {row[1]: row for row in existing if len(row) > 1}
    name_index = header.index('Family_Name')
    id_index = header.index('Family_ID')
    order = ordered_ids(existing, set(by_name), name_index)
    used = {row[id_index] for row in existing if len(row) > id_index and row[id_index]}
    notes = []
    out_rows = []
    for name in order:
        row = by_name[name]
        before = previous.get(name)
        cells = []
        for column in header:
            position = header.index(column)
            if column == 'Family_ID':
                known = before[id_index] if before is not None and len(before) > id_index else ''
                if known:
                    cells.append(known)
                else:
                    number = len(used) + 1
                    derived = 'F%03d' % number
                    while derived in used:
                        number += 1
                        derived = 'F%03d' % number
                    used.add(derived)
                    notes.append(
                        'family %r had no Family_ID in %s; derived %s'
                        % (name, FAMILY_FILE, derived)
                    )
                    cells.append(derived)
                continue
            source = FAMILY_SOURCE.get(column)
            if source is None:
                cells.append(
                    before[position] if before is not None and len(before) > position else ''
                )
                continue
            cells.append(sheet_text(before, position, row.get(source)))
        out_rows.append(cells)
    return header, out_rows, notes


# --- reporting -----------------------------------------------------------------


def drift(name, header, rows, key_column):
    """How the new file differs from the one on disk, by row id."""
    if name == TSV_FILE:
        old_header, old_rows = read_tsv(name)
    else:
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

    try:
        denomination_header, denomination_rows, findings, triplet_ids = build_denominations(local)
        family_header, family_rows, notes = build_families(local)
    except ExportError as error:
        die(str(error))

    if findings:
        for finding in findings:
            for error in finding['errors']:
                print(
                    'denominations row %d (%s) column %s: %s [%s]'
                    % (finding['index'], finding.get('id', '?'), error.get('column'),
                       error.get('message'), error.get('rule')),
                    file=sys.stderr,
                )
        raise SystemExit(
            'refusing to write: %d denomination row(s) failed validation' % len(findings)
        )

    # Measure the drift before the write, or the comparison would be against the
    # file this run just produced.
    denomination_drift = drift(TSV_FILE, denomination_header, denomination_rows, 0)
    family_drift = drift(FAMILY_FILE, family_header, family_rows, 1)

    if dry_run:
        print('dry run: no files written')
    else:
        write_tsv(TSV_FILE, denomination_header, denomination_rows)
        write_csv(FAMILY_FILE, family_header, family_rows)

    print('denominations: %d rows, %d columns, %d question triplets'
          % (len(denomination_rows), len(denomination_header), len(triplet_ids)))
    print('  drift: ' + denomination_drift)
    print('families: %d rows, %d columns' % (len(family_rows), len(family_header)))
    print('  drift: ' + family_drift)
    for note in notes:
        print('note: ' + note)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
