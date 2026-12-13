#!/usr/bin/env python3
"""Prove the CSV exporters round-trip an unchanged dataset byte for byte.

README.md ("A cell whose selection has not changed keeps the sheet's own
spelling — that is why an untouched export round-trips byte for byte") and the
exporters' own docstrings promise this. Nothing tested it: the drift line says
"0 changed", but nothing compared the bytes the writer produces with the bytes
that are committed.

This check runs each exporter for real against the *local* D1, but with its
DATA_DIR pointed at a temporary copy of data/. The committed files are the
comparison target, so a run can never touch the repository.

Usage:
  python scripts/check_export_roundtrip.py [--data-dir PATH]

Exit status is 0 only when every exporter succeeded and every file it wrote is
byte-identical to the committed one.
"""

import contextlib
import importlib.util
import io
import os
import shutil
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPTS = os.path.join(ROOT, 'scripts')
DATA_DIR = os.path.join(ROOT, 'data')

EXPORTERS = [
    ('export_scoring_csv.py', 'scoring'),
    ('export_questions_csv.py', 'questions'),
    ('export_denominations_csv.py', 'denominations'),
]


def load(path):
    spec = importlib.util.spec_from_file_location(os.path.basename(path)[:-3], path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def record(names, writer):
    def recorded(name, *args, **kwargs):
        names.append(name)
        return writer(name, *args, **kwargs)
    return recorded


def snapshot(directory):
    return {name: read(os.path.join(directory, name)) for name in os.listdir(directory)
            if os.path.isfile(os.path.join(directory, name))}


def read(path):
    with open(path, 'rb') as handle:
        return handle.read()


def first_difference(expected, actual):
    expected_lines = expected.decode('utf-8', 'replace').splitlines(True)
    actual_lines = actual.decode('utf-8', 'replace').splitlines(True)
    for number in range(min(len(expected_lines), len(actual_lines))):
        if expected_lines[number] != actual_lines[number]:
            return number + 1, expected_lines[number].rstrip('\n'), actual_lines[number].rstrip('\n')
    if len(expected_lines) != len(actual_lines):
        return min(len(expected_lines), len(actual_lines)) + 1, '%d lines' % len(expected_lines), '%d lines' % len(actual_lines)
    return None


def main(argv):
    data_dir = DATA_DIR
    if '--data-dir' in argv:
        data_dir = argv[argv.index('--data-dir') + 1]
    if not os.path.isdir(data_dir):
        raise SystemExit('data directory not found: %s' % data_dir)

    failures = 0
    for script, label in EXPORTERS:
        module = load(os.path.join(SCRIPTS, script))
        with tempfile.TemporaryDirectory() as workdir:
            for name in os.listdir(data_dir):
                source = os.path.join(data_dir, name)
                if os.path.isfile(source):
                    shutil.copy2(source, workdir)
            written = []
            module.DATA_DIR = workdir
            for writer in ('write_csv', 'write_tsv'):
                original = getattr(module, writer, None)
                if original is None:
                    continue
                setattr(module, writer, record(written, original))
            buffer = io.StringIO()
            try:
                with contextlib.redirect_stdout(buffer):
                    status = module.main(['--local'])
            except SystemExit as exit_status:
                status = exit_status.code
            if status not in (0, None):
                print('%s: exporter failed with status %s' % (label, status))
                print(buffer.getvalue())
                failures += 1
                continue
            if not written:
                print('%s: FAIL (exporter wrote nothing)' % label)
                failures += 1
                continue
            after = snapshot(workdir)
            for name in written:
                expected_path = os.path.join(data_dir, name)
                if not os.path.isfile(expected_path):
                    print('%s: FAIL %s did not exist before the run' % (label, name))
                    failures += 1
                    continue
                expected = read(expected_path)
                if after[name] == expected:
                    print('%s: ok %s' % (label, name))
                    continue
                difference = first_difference(expected, after[name])
                print('%s: FAIL %s is not byte-identical' % (label, name))
                if difference:
                    line, wanted, got = difference
                    print('  line %d: committed %r' % (line, wanted))
                    print('            written  %r' % (got,))
                failures += 1
    if failures:
        print('%d file(s) failed the round-trip' % failures)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
