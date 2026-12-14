#!/usr/bin/env python3
"""Shared helpers for the UI message catalogs and the translator round-trip.

The source of truth is ``frontend/messages/en.json`` (nested by group).  Every
translated locale is a sibling file, ``frontend/messages/<locale>.json``,
containing only that locale's strings; missing keys fall back to English at
runtime (see ``frontend/i18n/request.ts``).  The CSV handed to a translator is
a derived view: it is always safe to regenerate and never the place a
translation is stored.

Run by ``scripts/i18n_export.py`` and ``scripts/i18n_import.py``; tests live
in ``scripts/test_i18n_catalog.py``.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import tempfile
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
MESSAGES_DIR = ROOT_DIR / "frontend" / "messages"
DATA_DIR = ROOT_DIR / "data" / "i18n"
CONTEXT_PATH = DATA_DIR / "context.json"

SOURCE_LOCALE = "en"
EN_PATH = MESSAGES_DIR / "en.json"

# BCP 47-ish: zh-Hans, zh-Hant, pt-BR, en.  Kept deliberately strict because
# the value becomes a file name and a URL segment.
LOCALE_RE = re.compile(r"^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$")

# `{name}` placeholders, and the lead of an ICU argument such as
# `{count, plural, ...}`.  The catalog so far only uses simple placeholders,
# but the validator should not silently stop checking if plurals arrive.
PLACEHOLDER_RE = re.compile(r"\{([a-zA-Z_][a-zA-Z0-9_]*)(?=[,}])")

# Rich-text tags rendered by next-intl's `t.rich` (e.g. <link>…</link>).  A
# translation that drops or renames one would render the markup as literal
# text or throw, so the import validator compares the tag sets too.
TAG_RE = re.compile(r"</?([a-zA-Z][a-zA-Z0-9_]*)\s*>")

CSV_CONTEXT_HEADER = "context"


def validate_locale(locale: str) -> str:
    if not isinstance(locale, str) or not LOCALE_RE.match(locale):
        raise ValueError(f"not a valid locale code: {locale!r}")
    if locale == SOURCE_LOCALE:
        raise ValueError("the source locale is not a translation target")
    return locale


def locale_path(locale: str) -> Path:
    validate_locale(locale)
    return MESSAGES_DIR / f"{locale}.json"


def meta_path(locale: str) -> Path:
    validate_locale(locale)
    return DATA_DIR / f"{locale}.meta.json"


def csv_path(locale: str) -> Path:
    validate_locale(locale)
    return DATA_DIR / f"{locale}.csv"


def read_json(path: Path, default=None):
    try:
        with path.open(encoding="utf-8") as handle:
            return json.load(handle)
    except FileNotFoundError:
        if default is not None:
            return default
        raise


def write_text_atomic(path: Path, text: str) -> None:
    """Write the whole file or nothing; never leave a half-written catalog."""
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(
        prefix=path.name + ".", suffix=".tmp", dir=str(path.parent)
    )
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(text)
        os.replace(temporary, path)
    except BaseException:
        try:
            os.unlink(temporary)
        except FileNotFoundError:
            pass
        raise


def flatten(catalog: dict, prefix: str = "") -> dict[str, str]:
    """Turn ``{group: {key: text}}`` into ``{"group.key": text}``."""
    flat: dict[str, str] = {}
    for key, value in catalog.items():
        dotted = f"{prefix}.{key}" if prefix else key
        if isinstance(value, dict):
            flat.update(flatten(value, dotted))
        elif isinstance(value, str):
            flat[dotted] = value
        else:
            raise ValueError(f"message {dotted!r} is not a string: {type(value).__name__}")
    return flat


def unflatten(flat: dict[str, str]) -> dict:
    """Inverse of :func:`flatten`; rejects keys that collide with a branch."""
    root: dict = {}
    for key in sorted(flat):
        parts = key.split(".")
        if any(not part for part in parts):
            raise ValueError(f"empty path segment in key {key!r}")
        node = root
        for part in parts[:-1]:
            existing = node.setdefault(part, {})
            if not isinstance(existing, dict):
                raise ValueError(f"key {key!r} collides with a message at {part!r}")
            node = existing
        leaf = parts[-1]
        if leaf in node:
            raise ValueError(f"key {key!r} collides with an existing message")
        node[leaf] = flat[key]
    return root


def placeholder_names(text: str) -> set[str]:
    return set(PLACEHOLDER_RE.findall(text))


def tag_names(text: str) -> set[str]:
    return set(TAG_RE.findall(text))


def source_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def load_flat(path: Path) -> dict[str, str]:
    return flatten(read_json(path))


def load_locale(locale: str) -> dict[str, str]:
    path = locale_path(locale)
    if not path.exists():
        return {}
    return load_flat(path)


def dumps_json(data) -> str:
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def save_locale(locale: str, flat: dict[str, str]) -> None:
    write_text_atomic(locale_path(locale), dumps_json(unflatten(flat)))


def load_meta(locale: str) -> dict[str, str]:
    raw = read_json(meta_path(locale), default={"hashes": {}})
    hashes = raw.get("hashes")
    if not isinstance(hashes, dict):
        raise ValueError(f"{meta_path(locale)} has no 'hashes' object")
    return {str(key): str(value) for key, value in hashes.items()}


def save_meta(locale: str, hashes: dict[str, str]) -> None:
    payload = {
        "source_locale": SOURCE_LOCALE,
        "note": (
            "sha256 of the English text when the translation was last "
            "imported; a differing current English hash makes the row "
            "appear as 'stale' on export."
        ),
        "hashes": {key: hashes[key] for key in sorted(hashes)},
    }
    write_text_atomic(meta_path(locale), dumps_json(payload))


def load_context() -> dict[str, str]:
    """Optional per-key note, shown to the translator in the CSV."""
    raw = read_json(CONTEXT_PATH, default={})
    if not isinstance(raw, dict):
        return {}
    return {str(key): str(value) for key, value in raw.items()}


def export_rows(
    en_flat: dict[str, str],
    locale_flat: dict[str, str],
    hashes: dict[str, str],
    groups: set[str] | None = None,
    context: dict[str, str] | None = None,
) -> list[dict[str, str]]:
    """One row per English key, in English-catalog order."""
    context = context or {}
    rows: list[dict[str, str]] = []
    for key, english in en_flat.items():
        group = key.split(".", 1)[0]
        if groups and group not in groups:
            continue
        translated = locale_flat.get(key, "")
        if not translated:
            status = "new"
        elif hashes.get(key) == source_hash(english):
            status = "translated"
        else:
            status = "stale"
        rows.append(
            {
                "key": key,
                "group": group,
                "english": english,
                "translation": translated,
                "status": status,
                "context": formatter_note(english, context.get(key, "")),
            }
        )
    return rows


def formatter_note(english: str, note: str = "") -> str:
    """What the translator must leave untouched, plus any hand-written note.

    These are the machine-checked parts of a message (``validate_import``
    enforces both sets), so the CSV states them in the same row instead of
    relying on a separate briefing.
    """
    parts: list[str] = [note] if note else []
    tags = sorted(tag_names(english))
    if tags:
        parts.append(
            "keep markup tags paired and unchanged: "
            + ", ".join(f"<{tag}>…</{tag}>" for tag in tags)
        )
    placeholders = sorted(placeholder_names(english))
    if placeholders:
        parts.append(
            "keep placeholders unchanged: " + ", ".join("{" + name + "}" for name in placeholders)
        )
    return " · ".join(parts)


def validate_import(
    en_flat: dict[str, str],
    existing_flat: dict[str, str],
    rows: list[dict[str, str]],
) -> list[str]:
    """Return every problem with a translator-supplied CSV, not just the first."""
    problems: list[str] = []
    seen: set[str] = set()
    for line, row in enumerate(rows, start=2):  # header is line 1
        key = (row.get("key") or "").strip()
        translation = row.get("translation")
        translation = "" if translation is None else translation.strip()
        if not key:
            problems.append(f"line {line}: empty key")
            continue
        if key in seen:
            problems.append(f"line {line}: duplicate key {key!r}")
            continue
        seen.add(key)
        if key not in en_flat:
            problems.append(f"line {line}: unknown key {key!r}")
            continue
        if not translation:
            continue
        english = en_flat[key]
        expected = placeholder_names(english)
        actual = placeholder_names(translation)
        missing = sorted(expected - actual)
        extra = sorted(actual - expected)
        if missing:
            problems.append(
                f"line {line}: {key!r} is missing placeholder(s) {', '.join('{' + n + '}' for n in missing)}"
            )
        if extra:
            problems.append(
                f"line {line}: {key!r} has unexpected placeholder(s) {', '.join('{' + n + '}' for n in extra)}"
            )
        expected_tags = tag_names(english)
        actual_tags = tag_names(translation)
        missing_tags = sorted(expected_tags - actual_tags)
        extra_tags = sorted(actual_tags - expected_tags)
        if missing_tags:
            problems.append(
                f"line {line}: {key!r} is missing tag(s) {', '.join('<' + n + '>' for n in missing_tags)}"
            )
        if extra_tags:
            problems.append(
                f"line {line}: {key!r} has unexpected tag(s) {', '.join('<' + n + '>' for n in extra_tags)}"
            )
        if translation == english and english != "":
            # Not an error: some strings legitimately stay the same (brand
            # names).  Just surface the count elsewhere.
            continue
    for key in existing_flat:
        if key not in en_flat:
            problems.append(f"locale catalog has orphan key {key!r} (no longer in en.json)")
    return problems


def merge_import(
    en_flat: dict[str, str],
    existing_flat: dict[str, str],
    hashes: dict[str, str],
    rows: list[dict[str, str]],
) -> tuple[dict[str, str], dict[str, str], dict[str, int]]:
    """Merge non-empty translations by key; record the English hash they match."""
    merged = dict(existing_flat)
    merged_hashes = dict(hashes)
    stats = {"added": 0, "updated": 0, "unchanged": 0, "skipped_empty": 0}
    for row in rows:
        key = (row.get("key") or "").strip()
        translation = (row.get("translation") or "").strip()
        if not translation:
            stats["skipped_empty"] += 1
            continue
        previous = merged.get(key)
        if previous == translation:
            stats["unchanged"] += 1
            # Backfill a missing hash for translations that predate the meta
            # file, otherwise they would show as stale forever.
            if key not in merged_hashes and key in en_flat:
                merged_hashes[key] = source_hash(en_flat[key])
            continue
        merged[key] = translation
        merged_hashes[key] = source_hash(en_flat[key])
        if previous is None:
            stats["added"] += 1
        else:
            stats["updated"] += 1
    return merged, merged_hashes, stats
