#!/usr/bin/env python3
"""Export all six pipeline masters from D1.

The admin tool writes D1. The pipeline still reads the six files below, so this
is the one bridge back to data/: validate the complete set with shared/rules,
stage every changed file, then replace the masters. No schema column or
pipeline script is involved.

Inventory of what `scripts/generate_sql_seed.py` reads (confirmed against the
script and the committed master headers):

| File | Exact column order | Delimiter | Lines | D1 tables |
| --- | --- | --- | --- | --- |
| TheoCompass (v2.0) - QUESTION_MASTER.csv | Question_ID, Category_Code, Priority_Score, Differentiation_Power, [space]User_Familiarity, Theological_Importance, Category_Priority_Rank, Full_Question, Logical_Order_Deep. After the merge the generator reads Question_ID, Category_Code_x, Priority_Score_x, Full_Question_x. | comma (RFC CSV) | CRLF, no trailing newline | questions |
| TheoCompass (v2.0) - Hidden Dimensions.csv | Category, Question_ID, Question_Full_Text, then the keys of `dim_cols` in source order: Theol_Cons_Lib, Social_Cons_Lib, Counter_Pro_Modernity, Supernatural_Natural, Cultural_Sep_Eng, Clerical_Egal, Divine_Human_Agency, Communal_Individual, Liturgical_Spontaneous, Sacramental_Functional, Literal_Critical, Intellectual_Experiential. | comma (RFC CSV) | CRLF, no trailing newline | hidden_dimensions + questions |
| TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv | Answer_ID, Question_ID, Question_Full_Text, Answer, Full_Description, Theological_Label, then the keys of `score_cols` in source order: Theol_Cons_Lib, Social_Cons_Lib, Counter_Pro_Modern, Super_Nat, Cult_Sep_Eng, Cleric_Egal, Div_Hum_Agency, Commun_Indiv, Liturg_Spont, Sacram_Funct, Literal_Crit, Intellect_Exper. | comma (RFC CSV) | CRLF, no trailing newline | answer_options + answer_scoring |
| TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv | Denomination_ID, Denomination_Name, Denomination_Family, Founded_Year, Founded_Century, Region_Origin, Is_Active, Est_Members_Global, Description, Major_Proponents, then for each QID in this exact order a <QID>_Answer, <QID>_Certainty, <QID>_Tolerance triplet, then Column 107. QIDs: GOD_01, GOD_04, SCR_01, SCR_02, SCR_07, SCR_09, SAL_03, SAL_06, SAL_07, SAL_08, SAL_14, CHR_01, CHR_09, CHR_10, CHR_13, SAC_02, SAC_03, WOR_05, WOR_06, WOR_08, WOR_20, WOR_21, ESC_02, ESC_06, ESC_07, ETH_01, ETH_05, ETH_06, ETH_09, MET_03, MET_04, CHR_19. | tab | CRLF, no trailing newline | denominations + denomination_answers + denomination_selected_options |
| TheoCompass (v2.0) - QUIZ_SEQUENCE.csv | Question_ID, Category_Code, Priority_Score, Category_Rank, Category_Display_Order, Include_Quick, Display_Order_Quick, Include_Standard, Display_Order_Standard, Include_Deep, Display_Order_Deep. | comma (RFC CSV) | CRLF, no trailing newline | questions (mode + display-order columns) |
| TheoCompass (v2.0) - FAMILIES.csv | Family_ID, Family_Name, Founded_Century, Region_Origin, Est_Members_Global, Description. | comma (RFC CSV) | CRLF, no trailing newline | denomination_families |

`score_cols` and `dim_cols` are parsed from generate_sql_seed.py with ast;
their key order is the axis order. The question/sequence/families projections
and the D1-owned denomination columns mirror the generator's row reads. The
remaining workbook columns (priority/rank annotations, provenance, IDs and the
trailing spacer) have no D1 table, so they are preserved from the file on disk.

Usage:
  python3 scripts/export_masters.py [--dry-run] [--local]
      [--file questions|hidden|scoring|denominations|sequence|families]...

Without --file all six are built and validated before any file is replaced.
Without --local the default is the remote theocompass-db, like slice 3.
"""

import argparse
import ast
import csv
import hashlib
import io
import json
import math
import os
import re
import subprocess
import sys


ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API_DIR = os.path.join(ROOT, 'theocompass-api')
DATA_DIR = os.path.join(ROOT, 'data')
SEED_SCRIPT = os.path.join(ROOT, 'scripts', 'generate_sql_seed.py')
RULES_INDEX = os.path.join(ROOT, 'shared', 'rules', 'index.js')
CATEGORIES_JS = os.path.join(ROOT, 'shared', 'rules', 'categories.js')
DATABASE = 'theocompass-db'
NA = 'N/A'

QUESTION_FILE = 'TheoCompass (v2.0) - QUESTION_MASTER.csv'
HIDDEN_FILE = 'TheoCompass (v2.0) - Hidden Dimensions.csv'
SCORING_FILE = 'TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv'
DENOM_FILE = 'TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv'
SEQUENCE_FILE = 'TheoCompass (v2.0) - QUIZ_SEQUENCE.csv'
FAMILIES_FILE = 'TheoCompass (v2.0) - FAMILIES.csv'

QUESTIONS = 'questions'
HIDDEN = 'hidden'
SCORING = 'scoring'
DENOMINATIONS = 'denominations'
SEQUENCE = 'sequence'
FAMILIES = 'families'
ALL_KEYS = [QUESTIONS, HIDDEN, SCORING, DENOMINATIONS, SEQUENCE, FAMILIES]
FILES = {
    QUESTIONS: QUESTION_FILE,
    HIDDEN: HIDDEN_FILE,
    SCORING: SCORING_FILE,
    DENOMINATIONS: DENOM_FILE,
    SEQUENCE: SEQUENCE_FILE,
    FAMILIES: FAMILIES_FILE,
}
ALIASES = {
    'question': QUESTIONS, 'question_master': QUESTIONS,
    'hidden_dimensions': HIDDEN, 'scoring_matrix': SCORING, 'answers': SCORING,
    'denomination': DENOMINATIONS, 'doctrines': DENOMINATIONS, 'tsv': DENOMINATIONS,
    'quiz': SEQUENCE, 'quiz_sequence': SEQUENCE, 'family': FAMILIES,
}
for key, filename in FILES.items():
    ALIASES[key] = key
    ALIASES[filename] = key

# The committed workbook predates the admin tool and contains two shapes that
# D1 cannot reproduce. Keep them as narrow, reviewable compatibility data:
# - 93 reference questions were never given answer options;
# - 39 cells carry only a legacy certainty/tolerance judgement (no answer).
# Exporter-local exceptions must not turn into general bypasses for new rows.
LEGACY_OPTIONLESS_QUESTION_IDS = frozenset({
    'CHR_02', 'CHR_03', 'CHR_04', 'CHR_05', 'CHR_06', 'CHR_07', 'CHR_08', 'CHR_11',
    'CHR_12', 'CHR_14', 'CHR_15', 'CHR_16', 'CHR_17', 'CHR_18', 'CHR_20', 'ESC_01',
    'ESC_03', 'ESC_04', 'ESC_05', 'ESC_08', 'ETH_00', 'ETH_02', 'ETH_03', 'ETH_04',
    'ETH_07', 'ETH_08', 'ETH_10', 'ETH_11', 'ETH_12', 'ETH_13', 'ETH_14', 'ETH_15',
    'ETH_16', 'ETH_17', 'ETH_18', 'ETH_19', 'ETH_20', 'GOD_02', 'GOD_03', 'GOD_05',
    'GOD_06', 'GOD_07', 'MET_01', 'MET_02', 'MET_05', 'MET_06', 'MET_07', 'MET_08',
    'SAC_01', 'SAC_04', 'SAC_05', 'SAC_06', 'SAC_07', 'SAC_08', 'SAC_09', 'SAC_10',
    'SAL_01', 'SAL_02', 'SAL_04', 'SAL_05', 'SAL_09', 'SAL_10', 'SAL_11', 'SAL_12',
    'SAL_13', 'SAL_15', 'SCR_03', 'SCR_04', 'SCR_05', 'SCR_06', 'SCR_08', 'SCR_10',
    'WOR_01', 'WOR_02', 'WOR_03', 'WOR_04', 'WOR_07', 'WOR_09', 'WOR_10', 'WOR_11',
    'WOR_12', 'WOR_13', 'WOR_14', 'WOR_15', 'WOR_16', 'WOR_17', 'WOR_18', 'WOR_19',
    'WOR_22', 'WOR_23', 'WOR_24', 'WOR_25', 'WOR_26',
})

LEGACY_JUDGEMENT_ONLY_CELLS = frozenset({
    ('DENOM_006', 'SAL_03'), ('DENOM_008', 'ETH_05'), ('DENOM_010', 'SCR_02'),
    ('DENOM_010', 'ETH_09'), ('DENOM_014', 'SCR_02'), ('DENOM_014', 'SAL_07'),
    ('DENOM_014', 'WOR_21'), ('DENOM_014', 'ETH_05'), ('DENOM_015', 'WOR_21'),
    ('DENOM_024', 'WOR_20'), ('DENOM_024', 'ESC_02'), ('DENOM_024', 'ETH_01'),
    ('DENOM_024', 'ETH_05'), ('DENOM_044', 'ETH_05'), ('DENOM_059', 'GOD_01'),
    ('DENOM_059', 'WOR_20'), ('DENOM_078', 'SAL_03'), ('DENOM_078', 'SAL_14'),
    ('DENOM_078', 'SAC_02'), ('DENOM_078', 'SAC_03'), ('DENOM_088', 'ETH_09'),
    ('DENOM_094', 'GOD_01'), ('DENOM_094', 'SCR_02'), ('DENOM_094', 'SCR_07'),
    ('DENOM_094', 'SCR_09'), ('DENOM_094', 'SAL_06'), ('DENOM_094', 'WOR_06'),
    ('DENOM_094', 'WOR_08'), ('DENOM_094', 'WOR_20'), ('DENOM_094', 'WOR_21'),
    ('DENOM_094', 'ESC_06'), ('DENOM_094', 'ETH_05'), ('DENOM_094', 'ETH_06'),
    ('DENOM_094', 'ETH_09'), ('DENOM_192', 'ESC_06'), ('DENOM_192', 'ETH_09'),
    ('DENOM_193', 'GOD_04'), ('DENOM_193', 'SAL_07'), ('DENOM_211', 'ETH_09'),
})

# The two canonical silence pairs (docs/DATA_AUTHORING_RULES.md §3.2): a
# recorded silence is a denomination_answers row with a blank answer and one
# of these judgement pairs, plus no selected option.
SILENCE_PAIRS = frozenset({('Not Sure', 'Discerning'), ('Certain', 'Opposed')})


class ExportError(Exception):
    pass


def die(message):
    print('masters:export: ' + message, file=sys.stderr)
    raise SystemExit(1)


def read_text(path):
    with open(path, encoding='utf-8') as handle:
        return handle.read()


def seed_columns(variable):
    """Read a {csv column: db column} dictionary from the seed generator."""
    tree = ast.parse(read_text(SEED_SCRIPT))
    for node in ast.walk(tree):
        if not isinstance(node, ast.Assign) or len(node.targets) != 1:
            continue
        target = node.targets[0]
        if isinstance(target, ast.Name) and target.id == variable:
            value = ast.literal_eval(node.value)
            if not isinstance(value, dict) or not value:
                raise ExportError('%s in generate_sql_seed.py is not a non-empty dict' % variable)
            return value
    raise ExportError('%s not found in scripts/generate_sql_seed.py' % variable)


class _PandasStub:
    """Just enough pandas for the generator's parse_members()."""

    @staticmethod
    def isna(value):
        return value is None or (isinstance(value, float) and value != value)


def seed_function(name):
    """Compile one top-level helper from the generator, not a second parser."""
    tree = ast.parse(read_text(SEED_SCRIPT))
    for node in tree.body:
        if isinstance(node, ast.FunctionDef) and node.name == name:
            module = ast.Module(body=[node], type_ignores=[])
            namespace = {'re': re, 'pd': _PandasStub()}
            exec(compile(module, SEED_SCRIPT, 'exec'), namespace)
            return namespace[name]
    raise ExportError('%s not found in scripts/generate_sql_seed.py' % name)


def shared_metadata():
    """Read axes, category labels and mode flags from the shared JS modules."""
    script = (
        "import { readFileSync } from 'node:fs';\n"
        "import { pathToFileURL } from 'node:url';\n"
        "const paths = JSON.parse(readFileSync(0, 'utf8'));\n"
        "const rules = await import(pathToFileURL(paths.rules).href);\n"
        "const categories = await import(pathToFileURL(paths.categories).href);\n"
        "process.stdout.write(JSON.stringify({axisKeys: rules.AXIS_KEYS, "
        "categoryLabels: categories.CATEGORY_LABELS, modeFlags: rules.MODE_FLAGS}));"
    )
    result = subprocess.run(
        ['node', '--input-type=module', '-e', script],
        cwd=ROOT,
        input=json.dumps({'rules': RULES_INDEX, 'categories': CATEGORIES_JS}),
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise ExportError('could not import shared/rules: ' +
                          (result.stderr.strip() or result.stdout.strip()))
    try:
        payload = json.loads(result.stdout)
    except ValueError as error:
        raise ExportError('shared/rules metadata was not JSON: %s' % error)
    if len(payload.get('axisKeys') or []) != 12:
        raise ExportError('shared/rules AXIS_KEYS did not yield 12 axes')
    if not payload.get('categoryLabels'):
        raise ExportError('shared/rules CATEGORY_LABELS is empty')
    return payload


def axis_mapping(axis_keys, mapping, label):
    """Resolve generator columns to canonical shared axis names, in its order.

    The keys of the generator map are the CSV/TSV headers it reads. Its values
    are the D1 column names. The two vocabularies differ for hidden dimensions
    ('Counter_Pro_Modernity' in the sheet, 'counter_pro_modern' in D1 and
    'Counter_Pro_Modern' in shared/rules), so resolve via the D1 name rather
    than assuming the key equals AXIS_KEYS.
    """
    if len(mapping) != len(axis_keys):
        raise ExportError('%s in generate_sql_seed.py has %d columns; expected %d' %
                          (label, len(mapping), len(axis_keys)))
    by_db = {str(db).lower(): axis for axis, db in zip(axis_keys, axis_keys)}
    resolved = []
    seen = set()
    for column, db_column in mapping.items():
        axis = by_db.get(str(db_column).lower())
        if axis is None:
            raise ExportError('%s column %s resolves to unknown D1 column %s' %
                              (label, column, db_column))
        if axis in seen:
            raise ExportError('%s maps more than one column to axis %s' % (label, axis))
        seen.add(axis)
        resolved.append((column, db_column, axis))
    if len(seen) != len(axis_keys):
        raise ExportError('%s does not cover every shared AXIS_KEYS axis' % label)
    return resolved


def require_header(header, expected, filename):
    if header != expected:
        raise ExportError('%s header does not match the generator projection: %r' %
                          (filename, header))


def text(value):
    return '' if value is None else str(value)


def number_text(value):
    if value is None:
        return ''
    if isinstance(value, bool):
        return '1' if value else '0'
    if isinstance(value, (int, float)):
        number = float(value)
        if number.is_integer():
            return str(int(number))
        return repr(number)
    return str(value).strip()


def csv_text(value):
    """Slice 3's scorer cell convention: number or N/A for D1 NULL/blank."""
    if value is None:
        return NA
    if isinstance(value, str):
        cell = value.strip()
        return NA if cell == '' or cell.upper() == NA else cell
    return number_text(value)


def flag_text(value):
    return 'TRUE' if int(value or 0) else 'FALSE'


def sheet_text(previous, column, value):
    """Keep a sheet's spelling when only surrounding whitespace differs.

    Some committed cells carry stray spaces (and two question texts a CR
    before the CSV delimiter). They are the same value; preserving them is
    what makes an unchanged export byte-identical for build_precomputed.js.
    """
    cell = value or ''
    if previous is not None and len(previous) > column:
        old = previous[column]
        if old.strip() == cell.strip():
            return old
    return cell


def file_style(name):
    path = os.path.join(DATA_DIR, name)
    if not os.path.exists(path):
        return '\r\n', False
    with open(path, 'rb') as handle:
        data = handle.read()
    return ('\r\n' if b'\r\n' in data else '\n'), data.endswith(b'\n')


def read_delimited(name, delimiter):
    path = os.path.join(DATA_DIR, name)
    if not os.path.exists(path):
        return [], []
    with open(path, 'rb') as handle:
        raw = handle.read()
    text_body = raw.decode('utf-8')
    if text_body == '':
        return [], []
    with open(path, newline='', encoding='utf-8') as handle:
        rows = list(csv.reader(handle, delimiter=delimiter))
    for index, row in enumerate(rows, start=1):
        if len(row) != len(rows[0]):
            raise ExportError('%s line %d has %d cells; header has %d' %
                              (name, index, len(row), len(rows[0])))
    return rows[0], rows[1:]


def read_csv(name):
    return read_delimited(name, ',')


def read_tsv(name):
    return read_delimited(name, '\t')


def encode_delimited(header, rows, delimiter, newline, trailing):
    buffer = io.StringIO()
    if delimiter == ',':
        writer = csv.writer(buffer, delimiter=',', quotechar='"',
                            lineterminator=newline, doublequote=True)
        writer.writerow(header)
        writer.writerows(rows)
        result = buffer.getvalue()
    else:
        # The committed TSV is deliberately tab-delimited with literal quotes
        # inside values (for example: The "Beloved Disciple"). Python's CSV
        # writer would quote all of those and change every such row. Quote only
        # the structural cases a TSV cannot carry unquoted.
        def cell(value):
            field = '' if value is None else str(value)
            if ('\t' in field or '\n' in field or '\r' in field or
                    field.startswith('"')):
                return '"' + field.replace('"', '""') + '"'
            return field
        lines = [delimiter.join(cell(value) for value in row)
                 for row in [header] + rows]
        result = newline.join(lines)
    if result.endswith(newline):
        result = result[:-len(newline)]
    if trailing:
        result += newline
    return result  # return unencoded text; write_text encodes below


def write_csv(name, header, rows):
    newline, trailing = file_style(name)
    result = encode_delimited(header, rows, ',', newline, trailing)
    return write_text(name, result)


def write_tsv(name, header, rows):
    newline, trailing = file_style(name)
    result = encode_delimited(header, rows, '\t', newline, trailing)
    return write_text(name, result)


def write_text(name, content):
    path = os.path.join(DATA_DIR, name)
    with open(path, 'w', encoding='utf-8', newline='') as handle:
        handle.write(content)
    return path


def data_path(name):
    return os.path.join(DATA_DIR, name)


def hash_bytes(data):
    return hashlib.sha256(data).hexdigest()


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
        raise ExportError('wrangler d1 execute failed: ' +
                          (result.stderr.strip() or result.stdout.strip()))
    output = result.stdout
    start = output.find('[')
    if start < 0:
        raise ExportError('wrangler returned no JSON: ' + output.strip()[:400])
    try:
        payload, _ = json.JSONDecoder().raw_decode(output[start:])
    except ValueError as error:
        raise ExportError('wrangler returned unparseable JSON: %s' % error)
    if not payload:
        return []
    return payload[0].get('results') or []


def read_d1(local=False):
    """Eight SELECTs, one per table; never one query per denomination."""
    queries = {
        'questions': 'SELECT * FROM questions',
        'answer_options': 'SELECT * FROM answer_options',
        'answer_scoring': 'SELECT * FROM answer_scoring',
        'hidden_dimensions': (
            'SELECT h.*, q.full_text AS question_full_text, '
            'q.category_code AS category_code FROM hidden_dimensions h '
            'JOIN questions q ON q.id = h.question_id'
        ),
        'denominations': 'SELECT * FROM denominations',
        'denomination_answers': 'SELECT * FROM denomination_answers',
        'denomination_selected_options': 'SELECT * FROM denomination_selected_options',
        'denomination_families': 'SELECT * FROM denomination_families',
    }
    return {name: d1_rows(sql, local) for name, sql in queries.items()}


def ordered_ids(existing_rows, new_ids, id_column):
    current = [row[id_column] for row in existing_rows
               if len(row) > id_column and row[id_column]]
    seen = set(current)
    known = [value for value in current if value in new_ids]
    fresh = sorted(value for value in new_ids if value not in seen)
    return known + fresh


def previous_by_key(rows, key_column):
    return {row[key_column]: row for row in rows if len(row) > key_column}


def build_questions(db, meta, maps):
    filename = QUESTION_FILE
    header, existing = read_csv(filename)
    require_header(header, [
        'Question_ID', 'Category_Code', 'Priority_Score', 'Differentiation_Power',
        ' User_Familiarity', 'Theological_Importance', 'Category_Priority_Rank',
        'Full_Question', 'Logical_Order_Deep',
    ], filename)
    options_by_qid = {}
    for option in sorted(db['answer_options'], key=lambda row: str(row.get('id') or '')):
        options_by_qid.setdefault(str(option.get('question_id') or ''), []).append(option)
    scoring_by_id = {str(row.get('answer_id')): row
                     for row in db['answer_scoring']}
    questions_by_id = {str(row['id']): row for row in db['questions']}
    previous = previous_by_key(existing, 0)
    order = ordered_ids(existing, set(questions_by_id), 0)
    rows = []
    entries = []
    for index, qid in enumerate(order, start=1):
        row = questions_by_id[qid]
        before = previous.get(qid)
        optional = lambda column: (
            before[column] if before is not None and len(before) > column else '')
        out = [
            qid,
            text(row.get('category_code')),
            number_text(row.get('priority_score')),
            optional(3),
            optional(4),
            optional(5),
            optional(6),
            sheet_text(before, 7, text(row.get('full_text'))),
            optional(8),
        ]
        rows.append(out)
        q_options = []
        for option in options_by_qid.get(qid, []):
            option_id = str(option.get('id'))
            scoring_row = scoring_by_id.get(option_id)
            scoring = None
            if scoring_row is not None:
                scoring = {
                    axis: csv_text(scoring_row.get(db_col))
                    for _, db_col, axis in maps['score']
                }
            q_options.append({
                'id': option_id,
                'answer_text': option.get('answer_text'),
                'theological_label': option.get('theological_label'),
                'description': option.get('description'),
                'scoring': scoring,
            })
        record = {
            'id': qid,
            'category_code': row.get('category_code'),
            'priority_score': row.get('priority_score'),
            'full_text': row.get('full_text'),
            'include_quick': row.get('include_quick'),
            'include_standard': row.get('include_standard'),
            'include_deep': row.get('include_deep'),
            'display_order_quick': row.get('display_order_quick'),
            'display_order_standard': row.get('display_order_standard'),
            'display_order_deep': row.get('display_order_deep'),
            'options': q_options,
        }
        entries.append({
            'index': index, 'id': qid, 'record': record,
            'legacyOptionless': qid in LEGACY_OPTIONLESS_QUESTION_IDS,
        })
    return {
        'key': QUESTIONS, 'name': filename, 'kind': 'csv', 'header': header,
        'rows': rows, 'entries': entries,
    }


def axis_cells(row, mapping):
    "Return (headers, display cells, raw axis record) for one scoring row."
    header = [column for column, _, _ in mapping]
    cells = [csv_text(row.get(db_col)) for _, db_col, _ in mapping]
    axes = {axis: row.get(db_col) for _, db_col, axis in mapping}
    return header, cells, axes


def build_scoring(db, meta, maps):
    filename = SCORING_FILE
    header, existing = read_csv(filename)
    fixed = ['Answer_ID', 'Question_ID', 'Question_Full_Text', 'Answer',
             'Full_Description', 'Theological_Label']
    require_header(header, fixed + [column for column, _, _ in maps['score']], filename)
    questions = {str(row['id']): row for row in db['questions']}
    scoring_by_id = {str(row.get('answer_id')): row for row in db['answer_scoring']}
    by_id = {str(row['id']): row for row in db['answer_options']}
    previous = previous_by_key(existing, 0)
    order = ordered_ids(existing, set(by_id), 0)
    rows, entries = [], []
    for index, answer_id in enumerate(order, start=1):
        row = by_id[answer_id]
        before = previous.get(answer_id)
        question = questions.get(str(row.get('question_id') or ''), {})
        _, cells, axes = axis_cells(scoring_by_id.get(answer_id, {}), maps['score'])
        rows.append([
            answer_id,
            text(row.get('question_id')),
            sheet_text(before, 2, text(question.get('full_text'))),
            sheet_text(before, 3, text(row.get('answer_text'))),
            sheet_text(before, 4, text(row.get('description'))),
            sheet_text(before, 5, text(row.get('theological_label'))),
        ] + cells)
        entries.append({
            'index': index, 'id': answer_id, 'mode': 'answer', 'file': filename,
            'record': {'answer_id': answer_id, 'axes': axes},
        })
    return {
        'key': SCORING, 'name': filename, 'kind': 'csv', 'header': header,
        'rows': rows, 'entries': entries,
    }


def build_hidden(db, meta, maps):
    filename = HIDDEN_FILE
    header, existing = read_csv(filename)
    fixed = ['Category', 'Question_ID', 'Question_Full_Text']
    require_header(header, fixed + [column for column, _, _ in maps['hidden']], filename)
    labels = meta['categoryLabels']
    by_id = {str(row['question_id']): row for row in db['hidden_dimensions']}
    previous = previous_by_key(existing, 1)
    order = ordered_ids(existing, set(by_id), 1)
    rows, entries = [], []
    for index, qid in enumerate(order, start=1):
        row = by_id[qid]
        before = previous.get(qid)
        code = text(row.get('category_code'))
        category = labels.get(code, 'Other' if code == '' else code)
        _, cells, axes = axis_cells(row, maps['hidden'])
        rows.append([
            category, qid,
            sheet_text(before, 2, text(row.get('question_full_text'))),
        ] + cells)
        entries.append({
            'index': index, 'id': qid, 'mode': 'hidden', 'file': filename,
            'record': {'question_id': qid, 'axes': axes},
        })
    return {
        'key': HIDDEN, 'name': filename, 'kind': 'csv', 'header': header,
        'rows': rows, 'entries': entries,
    }


def build_sequence(db, meta, maps):
    filename = SEQUENCE_FILE
    header, existing = read_csv(filename)
    require_header(header, [
        'Question_ID', 'Category_Code', 'Priority_Score', 'Category_Rank',
        'Category_Display_Order', 'Include_Quick', 'Display_Order_Quick',
        'Include_Standard', 'Display_Order_Standard', 'Include_Deep',
        'Display_Order_Deep',
    ], filename)
    questions = {str(row['id']): row for row in db['questions']}
    previous = previous_by_key(existing, 0)
    order = ordered_ids(existing, set(questions), 0)
    rows = []
    shape_errors = []
    display_columns = {
        'display_order_quick': 'Display_Order_Quick',
        'display_order_standard': 'Display_Order_Standard',
        'display_order_deep': 'Display_Order_Deep',
    }
    for index, qid in enumerate(order, start=1):
        row = questions[qid]
        before = previous.get(qid)
        optional = lambda column: (
            before[column] if before is not None and len(before) > column else '')
        for db_column, file_column in display_columns.items():
            value = row.get(db_column)
            if value is not None and (
                    isinstance(value, bool) or not isinstance(value, (int, float)) or
                    not math.isfinite(value)):
                shape_errors.append({
                    'file': filename, 'row': index, 'column': file_column,
                    'rule': 'sequence_display_order_number',
                    'message': '%s is %r; expected a finite number or NULL' %
                               (db_column, value),
                })
        rows.append([
            qid,
            text(row.get('category_code')),
            number_text(row.get('priority_score')),
            optional(3), optional(4),
            flag_text(row.get('include_quick')),
            number_text(row.get('display_order_quick')),
            flag_text(row.get('include_standard')),
            number_text(row.get('display_order_standard')),
            flag_text(row.get('include_deep')),
            number_text(row.get('display_order_deep')),
        ])
    return {
        'key': SEQUENCE, 'name': filename, 'kind': 'csv', 'header': header,
        'rows': rows, 'entries': [], 'shapeErrors': shape_errors,
    }


def next_family_id(existing_rows, fresh_names):
    ids = [row[0] for row in existing_rows if row]
    numbers = []
    for value in ids:
        if value.upper().startswith('FAM_') and value[4:].isdigit():
            numbers.append(int(value[4:]))
    next_number = max(numbers or [0]) + 1
    assigned = {}
    for name in fresh_names:
        assigned[name] = 'FAM_%03d' % next_number
        next_number += 1
    return assigned


def build_families(db, meta, maps):
    filename = FAMILIES_FILE
    header, existing = read_csv(filename)
    require_header(header, [
        'Family_ID', 'Family_Name', 'Founded_Century', 'Region_Origin',
        'Est_Members_Global', 'Description',
    ], filename)
    family_rows = db['denomination_families']
    name_counts = {}
    for row in family_rows:
        name = str(row.get('family_name') or '')
        name_counts[name] = name_counts.get(name, 0) + 1
    families = {str(row['family_name']): row for row in family_rows}
    previous_by_name = {row[1]: row for row in existing if len(row) > 1}
    current_names = [row[1] for row in existing if len(row) > 1]
    known = [name for name in current_names if name in families]
    fresh = sorted(name for name in families if name not in set(current_names))
    new_ids = next_family_id(existing, fresh)
    rows = []
    shape_errors = []
    for index, name in enumerate(known + fresh, start=1):
        family = families[name]
        before = previous_by_name.get(name)
        if before is None:
            family_id = new_ids[name]
        else:
            family_id = before[0]
        if name.strip() == '':
            shape_errors.append({
                'file': filename, 'row': index, 'column': 'Family_Name',
                'rule': 'family_name_required',
                'message': 'family name is empty',
            })
        if name_counts.get(name, 0) > 1:
            shape_errors.append({
                'file': filename, 'row': index, 'column': 'Family_Name',
                'rule': 'family_name_unique',
                'message': 'family name %r appears %d times in D1' %
                           (name, name_counts[name]),
            })
        rows.append([
            family_id,
            name,
            sheet_text(before, 2, text(family.get('century'))),
            sheet_text(before, 3, text(family.get('region_origin'))),
            sheet_text(before, 4, text(family.get('approx_members'))),
            sheet_text(before, 5, text(family.get('description'))),
        ])
    return {
        'key': FAMILIES, 'name': filename, 'kind': 'csv', 'header': header,
        'rows': rows, 'entries': [], 'shapeErrors': shape_errors,
    }


def build_denominations(db, meta, maps):
    filename = DENOM_FILE
    header, existing = read_tsv(filename)
    if not header:
        raise ExportError('%s is missing; its header is the workbook authority' % filename)
    qids = [column[:-len('_Answer')] for column in header
            if column.endswith('_Answer')]
    require_header(header, [
        'Denomination_ID', 'Denomination_Name', 'Denomination_Family',
        'Founded_Year', 'Founded_Century', 'Region_Origin', 'Is_Active',
        'Est_Members_Global', 'Description', 'Major_Proponents',
    ] + [suffix for qid in qids for suffix in (
        qid + '_Answer', qid + '_Certainty', qid + '_Tolerance')] + ['Column 107'],
        filename)
    denominations = {str(row['id']): row for row in db['denominations']}
    selected = {(str(row.get('denomination_id')), str(row.get('question_id'))):
                row for row in db['denomination_selected_options']}
    answers = {(str(row.get('denomination_id')), str(row.get('question_id'))):
               row for row in db['denomination_answers']}
    previous = previous_by_key(existing, 0)
    order = ordered_ids(existing, set(denominations), 0)
    parse_members = seed_function('parse_members')
    rows, entries = [], []
    shape_errors = []

    for index, did in enumerate(order, start=1):
        row = denominations[did]
        before = previous.get(did)
        optional = lambda column: (
            before[column] if before is not None and len(before) > column else '')
        # The member estimate is REAL in D1 but a hundred human spellings in
        # the master. Keep the sheet's spelling only when the generator's own
        # parse_members() reads both it and the current D1 value identically.
        before_members = before[7] if before is not None and len(before) > 7 else ''
        members = row.get('est_members_global')
        if parse_members(before_members) == parse_members(members):
            members_out = before_members
        else:
            members_out = number_text(members)
        out = [
            did,
            sheet_text(before, 1, text(row.get('name'))),
            sheet_text(before, 2, text(row.get('family'))),
            sheet_text(before, 3, text(row.get('founded_year'))),
            optional(4),
            sheet_text(before, 5, text(row.get('region_origin'))),
            flag_text(row.get('is_active')),
            members_out,
            sheet_text(before, 8, text(row.get('description'))),
            optional(9),
        ]
        record_answers = []
        legacy_invalid_silences = []
        for qid in qids:
            sel = selected.get((did, qid)) or {}
            ans = answers.get((did, qid)) or {}
            answer = text(sel.get('answer_text')).strip()
            certainty = text(ans.get('certainty')).strip()
            tolerance = text(ans.get('tolerance')).strip()
            present = bool(answer or certainty or tolerance)
            legacy_judgement = False
            # generate_sql_seed.py skips any answer cell whose text is empty,
            # so its INSERT for denomination_answers never runs for a pair
            # with judgements but no selection. Thirty-nine reviewed pairs in
            # the committed workbook have that legacy shape. Preserve only
            # those pairs when D1 has no answer row at all; do not resurrect a
            # selection, and never generalize this to a new unanswered pair.
            if (not present and (did, qid) in LEGACY_JUDGEMENT_ONLY_CELLS and
                    before is not None and
                    len(before) > 10 + qids.index(qid) * 3 + 2):
                old_answer = before[10 + qids.index(qid) * 3]
                old_certainty = before[10 + qids.index(qid) * 3 + 1]
                old_tolerance = before[10 + qids.index(qid) * 3 + 2]
                if (old_answer == '' and old_certainty.strip() and
                        old_tolerance.strip()):
                    certainty, tolerance = old_certainty, old_tolerance
                    present = legacy_judgement = True
            valid_silence = bool(
                present and not answer and certainty and tolerance and
                (certainty, tolerance) in SILENCE_PAIRS)
            if legacy_judgement and not valid_silence:
                # These are the committed workbook's legacy cells whose labels
                # are not a canonical silence pair: flagged, not resurrected
                # into new data (no labels are invented for them).
                legacy_invalid_silences.append(qid)
            if (present and not ((answer or valid_silence) and certainty and tolerance)
                    and not legacy_judgement):
                missing = ('answer' if not answer else
                           'certainty' if not certainty else 'tolerance')
                column = qid + '_' + missing.capitalize()
                shape_errors.append({
                    'file': filename, 'row': index, 'column': column,
                    'rule': 'denomination_answer_triple_incomplete',
                    'message': 'answer, certainty and tolerance must be all '
                               'present or all blank (missing %s)' % missing,
                })
            if present and answer:
                # A changed selection comes from D1 as stored. Keep the sheet's
                # own spacing only when surrounding whitespace is the sole
                # difference; never split or re-join a multi-select value.
                answer_out = sheet_text(
                    before, 10 + qids.index(qid) * 3,
                    text(sel.get('answer_text')),
                )
            else:
                answer_out = ''
            if present and certainty and tolerance:
                out.extend([answer_out, certainty, tolerance])
                record_answers.append({
                    'question_id': qid,
                    'answer_text': sel.get('answer_text') or '',
                    'certainty': certainty,
                    'tolerance': tolerance,
                })
            else:
                out.extend(['', '', ''])
        out.append(optional(106))
        rows.append(out)
        entries.append({
            'index': index, 'id': did,
            'legacyInvalidSilences': legacy_invalid_silences,
            'record': {
                'id': did, 'name': row.get('name'), 'family': row.get('family'),
                'is_active': row.get('is_active'), 'description': row.get('description'),
                'answers': record_answers,
            },
        })

    options_by_question = {}
    for option in db['answer_options']:
        options_by_question.setdefault(str(option.get('question_id')), []).append(
            str(option.get('answer_text') or ''))
    context = {
        'questions': [{'id': str(row['id'])} for row in db['questions']],
        'optionsByQuestion': options_by_question,
        'families': [str(row['family_name']) for row in db['denomination_families']],
    }
    return {
        'key': DENOMINATIONS, 'name': filename, 'kind': 'tsv', 'header': header,
        'rows': rows, 'entries': entries, 'context': context,
        'shapeErrors': shape_errors,
    }


VALIDATOR_JS = """
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const payload = JSON.parse(readFileSync(0, 'utf8'));
const rules = await import(pathToFileURL(payload.rules).href);
const files = [];
let warnings = 0;
let optionlessRows = 0;
let legacyInvalidSilences = 0;
const record = (kind, entry, result) => {
  warnings += (result.warnings || []).length;
  for (const error of result.errors || []) {
    // The committed question master contains 93 reference rows that have no
    // answer options at all; only the 32 quiz questions carry options. The
    // admin list also reports validateQuestion's option-count rule on those
    // rows. Only the 93 reviewed legacy ids carry this exporter marker; a new
    // question with zero options still fails. Keep every other check.
    // the round-trip of unchanged rows. A one-option question still fails.
    if (kind === 'validateQuestion' && error.rule === 'question_option_count' &&
        entry.legacyOptionless === true &&
        (entry.record.options || []).length === 0) {
      optionlessRows += 1;
      continue;
    }
    // Two committed legacy cells (DENOM_059 GOD_01 / WOR_20) carry a blank
    // answer with labels that are not one of the two silence pairs. They are
    // reported (counted below) and kept untouched; no labels are invented for
    // them. Only these exact legacy cells carry the exporter marker.
    if (kind === 'validateDenomination' && error.rule === 'denomination_silence_pair' &&
        (entry.legacyInvalidSilences || []).some(qid => String(error.column || '').startsWith(qid + '_'))) {
      legacyInvalidSilences += 1;
      continue;
    }
    files.push({file: entry.file, validator: kind, index: entry.index,
      id: entry.id, error});
  }
};
for (const entry of payload.questions || []) {
  record('validateQuestion', entry, rules.validateQuestion(entry.record, {
    categories: payload.categories, modes: payload.modeFlags,
  }));
}
for (const entry of payload.scoring || []) {
  record('validateScoring', entry, rules.validateScoring(entry.record, {
    mode: entry.mode, row: entry.index,
  }));
}
for (const entry of payload.denominations || []) {
  record('validateDenomination', entry, rules.validateDenomination(
    entry.record, payload.denomContext));
}
process.stdout.write(JSON.stringify({findings: files, warnings, optionlessRows, legacyInvalidSilences}));
"""


def validate_outputs(outputs):
    """Run the three shared rules over the selected projections in one Node call."""
    payload = {
        'rules': RULES_INDEX,
        'categories': list(meta['categoryLabels'].keys()),
        'modeFlags': meta['modeFlags'],
        'questions': [], 'scoring': [], 'denominations': [],
        'denomContext': None,
    }
    findings = []
    for output in outputs.values():
        findings.extend(output.get('shapeErrors') or [])
        for entry in output.get('entries') or []:
            entry['file'] = output['name']
        if output['key'] == QUESTIONS:
            payload['questions'].extend(output.get('entries') or [])
        elif output['key'] in (SCORING, HIDDEN):
            payload['scoring'].extend(output.get('entries') or [])
        elif output['key'] == DENOMINATIONS:
            for entry in output.get('entries') or []:
                entry['file'] = output['name']
            payload['denominations'].extend(output.get('entries') or [])
            payload['denomContext'] = output['context']
    if payload['questions'] or payload['scoring'] or payload['denominations']:
        result = subprocess.run(
            ['node', '--input-type=module', '-e', VALIDATOR_JS],
            cwd=ROOT, input=json.dumps(payload), capture_output=True, text=True,
        )
        if result.returncode != 0:
            raise ExportError('shared/rules validation failed to run: ' +
                              (result.stderr.strip() or result.stdout.strip()))
        try:
            checked = json.loads(result.stdout)
        except ValueError as error:
            raise ExportError('shared/rules validator returned non-JSON: %s' % error)
        for finding in checked.get('findings') or []:
            error = finding.get('error') or {}
            findings.append({
                'file': finding.get('file'), 'row': finding.get('index'),
                'column': error.get('column'), 'rule': error.get('rule'),
                'message': error.get('message'),
                'validatorRow': error.get('row'),
                'validator': finding.get('validator'),
                'id': finding.get('id'),
            })
        warnings = int(checked.get('warnings') or 0)
        skipped_optionless = int(checked.get('optionlessRows') or 0)
        skipped_legacy_silence = int(checked.get('legacyInvalidSilences') or 0)
    else:
        warnings = 0
        skipped_optionless = 0
        skipped_legacy_silence = 0
    return findings, warnings, skipped_optionless, skipped_legacy_silence


def drift(output, before_bytes, after_bytes):
    key_column = {
        QUESTIONS: 0, SCORING: 0, HIDDEN: 1, SEQUENCE: 0,
        FAMILIES: 0, DENOMINATIONS: 0,
    }[output['key']]
    if output['kind'] == 'tsv':
        old_header, old_rows = read_tsv(output['name'])
    else:
        old_header, old_rows = read_csv(output['name'])
    if not old_header:
        summary = '%d added, 0 removed, 0 changed' % len(output['rows'])
    else:
        old = previous_by_key(old_rows, key_column)
        new = previous_by_key(output['rows'], key_column)
        added = sorted(set(new) - set(old))
        removed = sorted(set(old) - set(new))
        changed = sorted(k for k in set(old) & set(new) if old[k] != new[k])
        summary = '%d added, %d removed, %d changed' % (
            len(added), len(removed), len(changed))
        if changed:
            sample = changed[0]
            columns = [
                output['header'][i] if i < len(output['header']) else str(i)
                for i in range(min(len(old[sample]), len(new[sample])))
                if old[sample][i] != new[sample][i]
            ]
            summary += '; first change %s: %s' % (
                sample, ', '.join(columns[:6]))
        if old_header != output['header']:
            summary += '; header changed'
    same = before_bytes == after_bytes
    if same and old_header == output['header'] and old_rows == output['rows']:
        status = 'no changes'
    else:
        status = summary
    return status, hashlib.sha256(before_bytes or b'').hexdigest(), hashlib.sha256(after_bytes).hexdigest()


def write_atomic(outputs):
    """Stage every selected file, then replace all of them or roll back.

    Each file is replaced by a complete, fsynced temp file. A Python-level
    failure attempts to restore every file already replaced, first with an
    atomic rename and then by rewriting the original bytes if rename itself
    keeps failing. If a complete backup cannot be written, the current
    complete new file is left untouched and the partial backup path is
    reported. If a complete backup exists but rewriting still fails, that
    backup is retained. Errors name every recovery path instead of silently
    deleting it.

    Separate files have no single atomic rename, so a process kill between two
    replacements can still show a mixture of complete old/new files; the next
    export is idempotent and repairs that state.
    """
    staged = []
    originals = {}
    replaced = []
    try:
        for output in outputs.values():
            path = data_path(output['name'])
            originals[path] = open(path, 'rb').read() if os.path.exists(path) else None
            temporary = path + '.tmp'
            staged.append((temporary, path))
            with open(temporary, 'wb') as handle:
                handle.write(output['content'])
                handle.flush()
                os.fsync(handle.fileno())
        for temporary, path in staged:
            os.replace(temporary, path)
            replaced.append(path)
    except Exception as error:
        rollback_failures = []
        for temporary, _ in staged:
            try:
                if os.path.exists(temporary):
                    os.remove(temporary)
            except OSError as cleanup_error:
                rollback_failures.append('%s: %s' % (temporary, cleanup_error))
        for path in reversed(replaced):
            recovery = path + '.rollback.tmp'
            original = originals[path]
            if original is None:
                try:
                    if os.path.exists(path):
                        os.remove(path)
                except OSError as restore_error:
                    rollback_failures.append('%s: %s; recovery copy: none' %
                                             (path, restore_error))
                continue
            # A complete, fsynced backup is the precondition for any
            # destructive fallback below. If creating it fails, leave the
            # current (complete new) file untouched and report the partial
            # backup instead of truncating the only surviving copy.
            try:
                with open(recovery, 'wb') as handle:
                    handle.write(original)
                    handle.flush()
                    os.fsync(handle.fileno())
            except OSError as backup_error:
                rollback_failures.append(
                    '%s: could not create a complete recovery copy (%s); '
                    'restoration not attempted; partial recovery path: %s' %
                    (path, backup_error, recovery if os.path.exists(recovery) else 'none'))
                continue
            try:
                os.replace(recovery, path)
                continue
            except OSError:
                pass
            # Rename can fail while ordinary writes still work. A failed
            # rewrite leaves the complete backup at `recovery` for recovery.
            try:
                with open(path, 'wb') as handle:
                    handle.write(original)
                    handle.flush()
                    os.fsync(handle.fileno())
                if os.path.exists(recovery):
                    os.remove(recovery)
            except OSError as restore_error:
                rollback_failures.append(
                    '%s: %s; complete recovery copy: %s' %
                    (path, restore_error, recovery if os.path.exists(recovery) else 'none'))
        if rollback_failures:
            raise ExportError(
                'export failed (%s) and rollback was incomplete: %s' %
                (error, ' | '.join(rollback_failures))) from error
        raise


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--local', action='store_true',
                        help='read the local D1; default is the remote database')
    parser.add_argument('--file', action='append', default=[], metavar='NAME',
                        help='export only this master (repeatable)')
    args = parser.parse_args(argv)

    global meta
    try:
        selected = []
        for requested in args.file:
            key = ALIASES.get(requested)
            if key is None:
                raise ExportError('unknown --file %r; choose one of %s' %
                                  (requested, ', '.join(ALL_KEYS)))
            if key not in selected:
                selected.append(key)
        if not selected:
            selected = list(ALL_KEYS)
        selected = [key for key in ALL_KEYS if key in selected]

        meta = shared_metadata()
        maps = {
            'score': axis_mapping(meta['axisKeys'], seed_columns('score_cols'),
                                  'score_cols'),
            'hidden': axis_mapping(meta['axisKeys'], seed_columns('dim_cols'),
                                   'dim_cols'),
        }
        # A quick guard for the inventory premise: both maps name the same D1
        # columns, only their workbook column spellings differ.
        if ({db for _, db, _ in maps['score']} !=
                {db for _, db, _ in maps['hidden']}):
            raise ExportError('score_cols and dim_cols no longer address the same D1 axes')
        db = read_d1(args.local)
        builders = {
            QUESTIONS: build_questions,
            HIDDEN: build_hidden,
            SCORING: build_scoring,
            DENOMINATIONS: build_denominations,
            SEQUENCE: build_sequence,
            FAMILIES: build_families,
        }
        outputs = {}
        for key in selected:
            output = builders[key](db, meta, maps)
            output['content'] = (
                encode_delimited(output['header'], output['rows'], '\t',
                                 *file_style(output['name']))
                if output['kind'] == 'tsv' else
                encode_delimited(output['header'], output['rows'], ',',
                                 *file_style(output['name']))
            ).encode('utf-8')
            outputs[key] = output

        validation_outputs = dict(outputs)
        if SEQUENCE in outputs and QUESTIONS not in outputs:
            # QUIZ_SEQUENCE has no validator of its own; its flags and display
            # orders are checked by validateQuestion along with the master row.
            validation_outputs[QUESTIONS] = build_questions(db, meta, maps)
        findings, warnings, skipped_optionless, skipped_legacy_silence = validate_outputs(validation_outputs)
        if findings:
            for finding in findings:
                extra = ''
                if finding.get('validatorRow') is not None:
                    extra = ' [shared row %s, %s]' % (
                        finding['validatorRow'], finding.get('validator'))
                print('%s row %s column %s rule %s: %s%s' % (
                    finding.get('file'), finding.get('row'), finding.get('column'),
                    finding.get('rule'), finding.get('message'), extra),
                    file=sys.stderr)
            print('masters:export: refusing to write: %d validation error(s)' %
                  len(findings), file=sys.stderr)
            return 1

        lines = []
        all_same = True
        changed_count = 0
        for output in outputs.values():
            path = data_path(output['name'])
            before = open(path, 'rb').read() if os.path.exists(path) else b''
            after = output['content']
            status, before_hash, after_hash = drift(output, before, after)
            same = before == after
            all_same = all_same and same
            changed_count += 0 if same else 1
            lines.append('%s: %s; sha256 %s -> %s%s' % (
                output['name'], status, before_hash, after_hash,
                ' (identical)' if same else ''))

        if args.dry_run:
            print('dry run: no files written')
        elif not all_same:
            write_atomic(outputs)
        for line in lines:
            print(line)
        print('masters:export: ' + ('no changes' if all_same else
                                    '%d file(s) changed' % changed_count))
        if warnings:
            print('warnings: %d shared-rule warning(s), not blocking' % warnings)
        if skipped_optionless:
            print('note: validateQuestion option-count rule not applied to %d '
                  'committed optionless reference row(s)' % skipped_optionless)
        if skipped_legacy_silence:
            print('note: denomination_silence_pair rule not applied to %d '
                  'committed legacy judgement-only cell(s) with a non-silence '
                  'label pair (flagged; no labels invented)' % skipped_legacy_silence)
        return 0
    except ExportError as error:
        die(str(error))


meta = {}


if __name__ == '__main__':
    sys.exit(main())
