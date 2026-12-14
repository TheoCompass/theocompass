#!/usr/bin/env python3
"""Export translated/needs-translation UI strings to a CSV for a translator.

The CSV is derived from ``frontend/messages/en.json`` and
``frontend/messages/<locale>.json``; it is never the store.  See
``scripts/i18n_import.py`` for the way back.

Usage:
    python3 scripts/i18n_export.py --locale zh-Hans
    python3 scripts/i18n_export.py --locale zh-Hans --group roadmap --group home
    python3 scripts/i18n_export.py --locale zh-Hans --out /tmp/zh-Hans.csv
"""

from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path

from i18n_catalog import (
    EN_PATH,
    SOURCE_LOCALE,
    csv_path,
    export_rows,
    load_context,
    load_flat,
    load_locale,
    load_meta,
    validate_locale,
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--locale", required=True, help="target locale, e.g. zh-Hans")
    parser.add_argument(
        "--group",
        action="append",
        default=None,
        help="limit to one top-level group (repeatable); default: every group",
    )
    parser.add_argument("--out", help="CSV to write (default: data/i18n/<locale>.csv)")
    args = parser.parse_args(argv)

    locale = validate_locale(args.locale)
    en_flat = load_flat(EN_PATH)
    locale_flat = load_locale(locale)
    hashes = load_meta(locale)
    groups = set(args.group) if args.group else None
    if groups:
        known = {key.split(".", 1)[0] for key in en_flat}
        unknown = sorted(groups - known)
        if unknown:
            print(f"unknown group(s): {', '.join(unknown)}", file=sys.stderr)
            print(f"known groups: {', '.join(sorted(known))}", file=sys.stderr)
            return 2

    rows = export_rows(en_flat, locale_flat, hashes, groups=groups, context=load_context())
    out = Path(args.out) if args.out else csv_path(locale)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["key", "group", "english", locale, "status", "context"])
        for row in rows:
            writer.writerow(
                [row["key"], row["group"], row["english"], row["translation"], row["status"], row["context"]]
            )

    counts = {"new": 0, "translated": 0, "stale": 0}
    for row in rows:
        counts[row["status"]] += 1
    print(
        f"i18n_export: {out.relative_to(Path.cwd()) if out.is_relative_to(Path.cwd()) else out}"
        f" — {len(rows)} row(s): {counts['translated']} translated, {counts['new']} new, {counts['stale']} stale"
    )
    print(
        "  status: new = no translation yet; translated = matches the current English; "
        "stale = English changed since this translation was imported"
    )
    print("  translation column: " + locale)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
