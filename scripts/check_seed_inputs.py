#!/usr/bin/env python3
"""Refuse to reset a D1 database when the seed files it will need are missing.

db:reset-local / db:reset-remote drop every table in the database. data:sync-local /
data:sync-remote then seed from theocompass-api/seed.sql and roadmap_seed.sql, which are
gitignored and rebuilt by scripts/. On a fresh clone the wipe therefore happens first and
the seed fails second, leaving an empty-but-migrated database.

Run this before the wipe: it only reads local files and never touches D1.

Usage:
  python3 scripts/check_seed_inputs.py [--root PATH]
"""

import argparse
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

REQUIRED = [
    ('theocompass-api/seed.sql', 'python scripts/generate_sql_seed.py'),
    ('theocompass-api/roadmap_seed.sql', 'python scripts/generate_roadmap_seed.py'),
]


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--root', default=ROOT, help='repository root to inspect (default: the checkout)')
    arguments = parser.parse_args(argv)

    failures = []
    for relative, rebuild in REQUIRED:
        path = os.path.join(arguments.root, relative)
        if not os.path.isfile(path):
            failures.append((relative, 'is missing', rebuild))
        elif os.path.getsize(path) == 0:
            failures.append((relative, 'is empty', rebuild))
        else:
            with open(path, 'rb') as handle:
                if b'INSERT' not in handle.read(4096):
                    failures.append((relative, 'does not start with INSERT statements', rebuild))
            if not any(f[0] == relative for f in failures):
                print('ok %s' % relative)

    if not failures:
        return 0

    print('refusing to reset: the seed files are not ready', file=sys.stderr)
    for relative, problem, rebuild in failures:
        print('  %s %s' % (relative, problem), file=sys.stderr)
        print('    rebuild with: %s' % rebuild, file=sys.stderr)
    return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
