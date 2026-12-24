"""Shared constants, readers and text helpers for export_masters.py.

`DATA_DIR` is a module global on purpose: scripts/check_export_roundtrip.py
loads export_masters.py by path, patches its DATA_DIR to a temp copy and runs
main() without touching the committed data. export_masters.main() mirrors its
DATA_DIR here, and every reader/writer resolves it at call time.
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
    QUESTIONS: QUESTION_FILE, HIDDEN: HIDDEN_FILE, SCORING: SCORING_FILE,
    DENOMINATIONS: DENOM_FILE, SEQUENCE: SEQUENCE_FILE, FAMILIES: FAMILIES_FILE,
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
    """Resolve generator columns to canonical shared axis names, in its order."""
    if len(mapping) != len(axis_keys):
        raise ExportError('%s in generate_sql_seed.py has %d columns; expected %d' %
                          (label, len(mapping), len(axis_keys)))
    by_db = {str(db).lower(): axis for axis, db in zip(axis_keys, axis_keys)}
    resolved, seen = [], set()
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
        return str(int(number)) if number.is_integer() else repr(number)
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
    """Keep a sheet's spelling when only surrounding whitespace differs."""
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
    if raw.decode('utf-8') == '':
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
    return result
def data_path(name):
    return os.path.join(DATA_DIR, name)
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
