"""Check that the seeder applies the shared axis rule instead of guessing.

Run with the project interpreter: `python3 scripts/test_seed_axes.py`
(or `npm run data:check`, which also validates the live master data).
"""

import contextlib
import hashlib
import io
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import generate_sql_seed as seed


def rule_of(raw, axis='super_nat'):
    findings = seed.validate_axis_cells([{'axis': axis, 'raw': raw, 'where': 'fixture:1:cell'}])
    return findings[0]['rule'] if findings else None


CASES = [
    ('', 'axis_numeric'),        # empty is an error, not a silent NULL
    ('   ', 'axis_numeric'),
    ('abc', 'axis_numeric'),
    ('150', 'axis_range'),       # out of range is an error, not a passthrough
    ('-1', 'axis_range'),
    ('N/A', None),               # the semantic marker INVARIANTS.md defines
    ('n/a', None),
    ('42.5', None),
    ('  7  ', None),
]

for raw, expected in CASES:
    got = rule_of(raw)
    assert got == expected, f'{raw!r}: expected {expected}, got {got}'

live = seed.axis_cells()
assert len(live) > 11000, f'expected the full master matrix, saw {len(live)} cells'
findings = seed.validate_axis_cells(live)
assert findings == [], f'{len(findings)} invalid axis cell(s), e.g. {findings[:3]}'

print(f'✅ axis rule: {len(CASES)} branch cases and {len(live)} live cells pass')

# The gate has to stop the pipeline, not only report: an invalid cell exits 1 and
# seed.sql is never touched.
SEED = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'theocompass-api', 'seed.sql')


def digest(path):
    with open(path, 'rb') as handle:
        return hashlib.sha256(handle.read()).hexdigest()


before = digest(SEED)
original_axis_cells = seed.axis_cells
stderr = io.StringIO()
try:
    seed.axis_cells = lambda: [{'axis': 'super_nat', 'raw': '150', 'where': 'fixture:9:Super_Nat'}]
    with contextlib.redirect_stderr(stderr):
        seed.main()
except SystemExit as exit_code:
    assert exit_code.code == 1, exit_code.code
else:
    raise AssertionError('main() finished although an axis cell was invalid')
finally:
    seed.axis_cells = original_axis_cells

assert digest(SEED) == before, 'seed.sql changed although an axis cell was invalid'
assert 'axis_range' in stderr.getvalue(), stderr.getvalue()
assert 'fixture:9:Super_Nat' in stderr.getvalue(), stderr.getvalue()

print('✅ gate: invalid cell exits 1 and leaves seed.sql byte-identical')

# Schema lives in migrations/0011_reference_schema.sql; the generated seed may
# only DELETE and INSERT. Reintroducing a DROP or CREATE here would let a seed
# destroy a column a migration added (0010's answer_option_id), which is the
# exact failure this file's neighbours exist to prevent.
GENERATOR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'generate_sql_seed.py')
SOURCE = open(GENERATOR, encoding='utf-8').read()
for ddl in ('DROP TABLE', 'CREATE TABLE', 'ALTER TABLE', 'CREATE INDEX'):
    assert ddl not in SOURCE, f'{ddl} belongs in migrations/, not the seed generator'

print('✅ ownership: the generator emits DDL for no table')

# Every migration on disk must be tracked, or a clone silently lacks schema it
# needs (0009 and 0010 were both untracked until F1 committed them).
import subprocess
MIGRATIONS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'theocompass-api', 'migrations')
on_disk = sorted(name for name in os.listdir(MIGRATIONS) if name.endswith('.sql'))
REPO_ROOT = os.path.dirname(os.path.dirname(MIGRATIONS))
tracked = subprocess.run(
    ['git', 'ls-files', '--', 'theocompass-api/migrations'],
    cwd=REPO_ROOT, capture_output=True, text=True, check=True,
).stdout.split()
untracked = sorted(set(on_disk) - {os.path.basename(path) for path in tracked})
assert not untracked, f'untracked migration(s): {", ".join(untracked)}'

print(f'✅ migrations: all {len(on_disk)} files are tracked')
