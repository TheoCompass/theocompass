#!/usr/bin/env python3
"""Merge a translator's returned CSV into frontend/messages/<locale>.json.

Rows are matched by key.  Only the locale column is read; English is never
modified here.  Empty cells are skipped (they never erase an existing
translation).  A CSV that fails validation is rejected whole: neither the
catalog nor its metadata is written.

Usage:
    python3 scripts/i18n_import.py --locale zh-Hans --from data/i18n/zh-Hans.csv
    python3 scripts/i18n_import.py --locale zh-Hans --from ~/Downloads/zh-Hans.csv --dry-run
"""

from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path

from i18n_catalog import (
    EN_PATH,
    csv_path,
    load_flat,
    load_locale,
    load_meta,
    merge_import,
    save_locale,
    save_meta,
    source_hash,
    validate_import,
    validate_locale,
)


def read_translation_rows(path: Path, locale: str) -> tuple[list[dict[str, str]], list[str]]:
    problems: list[str] = []
    rows: list[dict[str, str]] = []
    # utf-8-sig strips the BOM that a Google Sheets "Download as CSV" adds.
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        fields = reader.fieldnames or []
        if "key" not in fields:
            return [], [f"CSV has no 'key' column (found: {', '.join(fields) or 'nothing'})"]
        if locale not in fields:
            return [], [
                f"CSV has no {locale!r} column (found: {', '.join(fields)})"
            ]
        for row in reader:
            rows.append(
                {
                    "key": row.get("key") or "",
                    "translation": row.get(locale) or "",
                }
            )
    if not rows:
        problems.append("CSV has no data rows")
    return rows, problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--locale", required=True, help="target locale, e.g. zh-Hans")
    parser.add_argument("--from", dest="source", help="CSV returned by the translator (default: data/i18n/<locale>.csv)")
    parser.add_argument("--dry-run", action="store_true", help="validate and report; write nothing")
    args = parser.parse_args(argv)

    locale = validate_locale(args.locale)
    source = Path(args.source) if args.source else csv_path(locale)
    if not source.exists():
        print(f"i18n_import: {source} does not exist", file=sys.stderr)
        return 2

    en_flat = load_flat(EN_PATH)
    existing_flat = load_locale(locale)
    hashes = load_meta(locale)

    rows, problems = read_translation_rows(source, locale)
    problems += validate_import(en_flat, existing_flat, rows)
    if problems:
        print(f"i18n_import: rejected {source} — {len(problems)} problem(s); nothing written", file=sys.stderr)
        for problem in problems[:100]:
            print(f"  {problem}", file=sys.stderr)
        if len(problems) > 100:
            print(f"  … and {len(problems) - 100} more", file=sys.stderr)
        return 1

    merged, merged_hashes, stats = merge_import(en_flat, existing_flat, hashes, rows)
    print(
        f"i18n_import: {source} -> {locale}: {stats['added']} added, {stats['updated']} updated, "
        f"{stats['unchanged']} unchanged, {stats['skipped_empty']} empty cell(s) skipped"
    )
    stale = sum(
        1
        for key, english in en_flat.items()
        if key in merged and merged_hashes.get(key) != source_hash(english)
    )
    if stale:
        print(f"  note: {stale} translated key(s) still match older English text — see status 'stale' on export")
    if args.dry_run:
        print("  dry run: nothing written")
        return 0
    save_locale(locale, merged)
    save_meta(locale, merged_hashes)
    print(f"  wrote frontend/messages/{locale}.json and data/i18n/{locale}.meta.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
