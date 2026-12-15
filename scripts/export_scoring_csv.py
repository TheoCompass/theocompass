#!/usr/bin/env python3
"""Compatibility wrapper: export scoring + hidden dimensions via export_masters.

Slice 4 folds the scoring-only bridge into the one all-masters export. This
entry point stays so existing `npm run scoring:export` habits keep working.
All flags (for example --dry-run and --local) pass straight through.
"""
import os
import subprocess
import sys


ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TARGET = os.path.join(ROOT, 'scripts', 'export_masters.py')


def main(argv=None):
    args = list(sys.argv[1:] if argv is None else argv)
    return subprocess.call(
        [sys.executable, TARGET, '--file', 'scoring', '--file', 'hidden'] + args
    )


if __name__ == '__main__':
    raise SystemExit(main())
