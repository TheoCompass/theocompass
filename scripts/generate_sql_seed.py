import pandas as pd
import re
import os
import hashlib
import json
import subprocess
import sys
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.join(SCRIPT_DIR, '..')
DATA_DIR = os.path.join(ROOT_DIR, 'data')
PRECOMP_DIR = os.path.join(ROOT_DIR, 'precomputed')
MIGRATIONS_DIR = os.path.join(ROOT_DIR, 'theocompass-api', 'migrations')
FILES = {
    'questions': os.path.join(DATA_DIR, 'TheoCompass (v2.0) - QUESTION_MASTER.csv'),
    'answers': os.path.join(DATA_DIR, 'TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv'),
    'doctrines': os.path.join(DATA_DIR, 'TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv'),
    'hidden_dims': os.path.join(DATA_DIR, 'TheoCompass (v2.0) - Hidden Dimensions.csv'), # Fixed filename spacing
    'sequence': os.path.join(DATA_DIR, 'TheoCompass (v2.0) - QUIZ_SEQUENCE.csv'),
    'families': os.path.join(DATA_DIR, 'TheoCompass (v2.0) - FAMILIES.csv'),
    'mode_summary': os.path.join(PRECOMP_DIR, 'denomination_mode_summary.csv')
}
OUTPUT_FILE = os.path.join(ROOT_DIR, 'theocompass-api', 'seed.sql')
dim_cols = {
    'Theol_Cons_Lib': 'theol_cons_lib', 'Social_Cons_Lib': 'social_cons_lib',
    'Counter_Pro_Modernity': 'counter_pro_modern', 'Supernatural_Natural': 'super_nat',
    'Cultural_Sep_Eng': 'cult_sep_eng', 'Clerical_Egal': 'cleric_egal',
    'Divine_Human_Agency': 'div_hum_agency', 'Communal_Individual': 'commun_indiv',
    'Liturgical_Spontaneous': 'liturg_spont', 'Sacramental_Functional': 'sacram_funct',
    'Literal_Critical': 'literal_crit', 'Intellectual_Experiential': 'intellect_exper'
}
score_cols = {
    'Theol_Cons_Lib': 'theol_cons_lib', 'Social_Cons_Lib': 'social_cons_lib',
    'Counter_Pro_Modern': 'counter_pro_modern', 'Super_Nat': 'super_nat',
    'Cult_Sep_Eng': 'cult_sep_eng', 'Cleric_Egal': 'cleric_egal',
    'Div_Hum_Agency': 'div_hum_agency', 'Commun_Indiv': 'commun_indiv',
    'Liturg_Spont': 'liturg_spont', 'Sacram_Funct': 'sacram_funct',
    'Literal_Crit': 'literal_crit', 'Intellect_Exper': 'intellect_exper'
}
RULES_MODULE = 'shared/rules/index.js'
AXIS_VALIDATOR_JS = """
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const payload = JSON.parse(readFileSync(0, 'utf8'));
const rule = await import(pathToFileURL(payload.module).href);
const findings = [];
for (const cell of payload.cells) {
  const error = rule.validateAxisValue(cell.axis, cell.raw);
  if (error) findings.push({ where: cell.where, rule: error.rule, message: error.message });
}
process.stdout.write(JSON.stringify(findings));
"""
AXIS_COLUMNS = {
    FILES['hidden_dims']: dim_cols,
    FILES['answers']: score_cols,
    FILES['mode_summary']: {
        'Theol_Cons_Lib_avg': 'theol_cons_lib',
        'Social_Cons_Lib_avg': 'social_cons_lib',
        'Counter_Pro_Modern_avg': 'counter_pro_modern',
        'Super_Nat_avg': 'super_nat',
        'Cult_Sep_Eng_avg': 'cult_sep_eng',
        'Cleric_Egal_avg': 'cleric_egal',
        'Div_Hum_Agency_avg': 'div_hum_agency',
        'Commun_Indiv_avg': 'commun_indiv',
        'Liturg_Spont_avg': 'liturg_spont',
        'Sacram_Funct_avg': 'sacram_funct',
        'Literal_Crit_avg': 'literal_crit',
        'Intellect_Exper_avg': 'intellect_exper',
    },
}
def axis_cells():
    """Every axis cell in the master data, as raw text plus a file:row:column label."""
    cells = []
    for path, columns in AXIS_COLUMNS.items():
        frame = pd.read_csv(path, dtype=str, keep_default_na=False)
        for offset, row in enumerate(frame.itertuples(index=False), start=2):
            values = dict(zip(frame.columns, row))
            for csv_col, axis in columns.items():
                if csv_col in values:
                    cells.append({
                        'axis': axis,
                        'raw': values[csv_col],
                        'where': f'{os.path.relpath(path, ROOT_DIR)}:{offset}:{csv_col}',
                    })
    return cells
def validate_axis_cells(cells):
    """Run shared/rules/axes.js over the cells; returns the findings."""
    if not cells:
        return []
    result = subprocess.run(
        ['node', '--input-type=module', '-e', AXIS_VALIDATOR_JS],
        cwd=ROOT_DIR,
        input=json.dumps({'module': RULES_MODULE, 'cells': cells}),
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise SystemExit('the axis rule failed to run: ' + (result.stderr.strip() or result.stdout.strip()))
    return json.loads(result.stdout or '[]')
def report_axis_findings(findings):
    """Print every finding and stop; a bad cell must never reach seed.sql."""
    print(f'❌ {len(findings)} axis cell(s) are invalid; seed.sql was not written.', file=sys.stderr)
    for finding in findings:
        print(f"  {finding['where']} — {finding['rule']}: {finding['message']}", file=sys.stderr)
    sys.exit(1)
def clean_str(val):
    if pd.isna(val):
        return 'NULL'
    cleaned = str(val).strip().replace("'", "''")
    return f"'{cleaned}'"
def clean_num(val):
    if pd.isna(val) or val == 'N/A' or str(val).strip() == '':
        return 'NULL'
    try:
        return str(float(val))
    except ValueError:
        return 'NULL'
def parse_members(val):
    """Parse textual membership estimates into a REAL for SQL.

    Handles the formats present in the source TSV, e.g.:
        '~600,000'        -> 600000.0
        '~1.3 Billion'    -> 1300000000.0
        '~4.5 Million'    -> 4500000.0
        '~20,000 (Monks)' -> 20000.0   (parenthetical dropped)
        '~2-6 Million'    -> 4000000.0 (range -> midpoint)
        'Unknown'/blank   -> NULL
    """
    if pd.isna(val):
        return 'NULL'
    s = str(val).strip().lower().replace(',', '')
    if s in ('', 'unknown', 'n/a', 'none', '-', '?'):
        return 'NULL'
    s = re.sub(r'\(.*?\)', '', s).strip()               # drop '(Monks)' etc.
    s = s.replace('~', '').replace('+', '')
    s = s.replace('\u2013', '-').replace('\u2014', '-').strip()  # en/em dash -> hyphen
    m = re.match(r'^([0-9]*\.?[0-9]+)(?:\s*-\s*([0-9]*\.?[0-9]+))?\s*(thousand|million|billion|k|m|b)?$', s)
    if not m:
        return 'NULL'
    mult = {'thousand': 1e3, 'k': 1e3, 'million': 1e6, 'm': 1e6, 'billion': 1e9, 'b': 1e9}.get(m.group(3), 1.0)
    low = float(m.group(1))
    if m.group(2):
        value = (low + float(m.group(2))) / 2.0 * mult
    else:
        value = low * mult
    return str(float(value))
def parse_cert(val):
    """Map a textual Certainty value to the 0-3 scale used by the API engine."""
    if pd.isna(val):
        return None
    s = str(val).strip().lower()
    if s == '' or 'uncertain' in s or 'not sure' in s:
        return 0
    if 'certain' in s:
        return 3
    if 'pretty' in s:
        return 2
    if 'leaning' in s:
        return 1
    return 0
def compute_dataset_version():
    """Deterministic version = YYYY.MM.DD-<short hash>.

    Prefers the value produced by build_precomputed.js (written to
    precomputed/dataset_version.txt) so D1 app_meta matches the KV/manifest
    version exactly. Falls back to recomputing from the raw source files
    (excluding the derived mode_summary) using the same hash scheme.
    """
    version_file = os.path.join(PRECOMP_DIR, 'dataset_version.txt')
    if os.path.exists(version_file):
        with open(version_file, 'r', encoding='utf-8') as fh:
            v = fh.read().strip()
            if v:
                return v
    from datetime import datetime
    h = hashlib.sha256()
    for key in sorted(FILES.keys()):
        if key == 'mode_summary':
            continue
        p = FILES[key]
        if os.path.exists(p):
            with open(p, 'rb') as fh:
                h.update(fh.read())
    return f"{datetime.utcnow().strftime('%Y.%m.%d')}-{h.hexdigest()[:8]}"
def backfill_selected_options_sql():
    """0010's selected-option backfill, extracted so there is exactly one copy.

    Reads the block between the BEGIN/END BACKFILL_SELECTED_OPTIONS markers in
    migrations/0010_selected_option_fk.sql and returns it for the seed to append
    after the inserts. A missing marker is fatal: seeding rows with a NULL
    answer_option_id and no way to notice is the failure 0010 exists to prevent.
    """
    path = os.path.join(MIGRATIONS_DIR, '0010_selected_option_fk.sql')
    with open(path, 'r', encoding='utf-8') as fh:
        text = fh.read()
    match = re.search(
        r'^-- BEGIN BACKFILL_SELECTED_OPTIONS\n(.*?)^-- END BACKFILL_SELECTED_OPTIONS$',
        text,
        re.S | re.M,
    )
    if not match:
        raise SystemExit(
            f"generate_sql_seed: no BEGIN/END BACKFILL_SELECTED_OPTIONS markers in {path}; "
            "refusing to emit selected-option rows with no answer_option_id."
        )
    header = "-- BACKFILL: selected-option ids (extracted verbatim from migrations/0010)"
    return header + "\n" + match.group(1).rstrip() + "\n"
def main(check_only=False):
    cells = axis_cells()
    findings = validate_axis_cells(cells)
    if findings:
        report_axis_findings(findings)
    print(f'✅ Axis rule: {len(cells)} cells valid.')
    if check_only:
        print('✅ --check-only: seed.sql left untouched.')
        return
    print("🚀 Starting SQL Seed Generation...")
    from generate_sql_seed_sections import build_statements
    sql_statements = build_statements({
        'files': FILES,
        'clean_str': clean_str,
        'clean_num': clean_num,
        'parse_members': parse_members,
        'parse_cert': parse_cert,
        'axis_columns': AXIS_COLUMNS,
        'dataset_version': compute_dataset_version(),
        'backfill': backfill_selected_options_sql(),
    })
    with open(OUTPUT_FILE, 'w', encoding='utf-8') as f:
        f.write('\n'.join(sql_statements))
    print(f"\n✅ Success! Wrote {len(sql_statements)} SQL statements to {OUTPUT_FILE}")
if __name__ == '__main__':
    main(check_only='--check-only' in sys.argv[1:])
