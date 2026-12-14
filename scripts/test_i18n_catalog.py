#!/usr/bin/env python3
"""Tests for the UI translation round-trip (scripts/i18n_*.py).

Run with:  python3 -m unittest scripts/test_i18n_catalog.py
"""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from i18n_catalog import (  # noqa: E402
    EN_PATH,
    export_rows,
    flatten,
    load_flat,
    merge_import,
    placeholder_names,
    read_json,
    source_hash,
    tag_names,
    unflatten,
    validate_import,
)


class FlattenTests(unittest.TestCase):
    def test_roundtrip(self):
        nested = {"group": {"one": "One", "two": "Two"}, "a11y": {"label": "Label"}}
        self.assertEqual(flatten(nested), {"group.one": "One", "group.two": "Two", "a11y.label": "Label"})
        self.assertEqual(unflatten(flatten(nested)), {"a11y": {"label": "Label"}, "group": {"one": "One", "two": "Two"}})

    def test_non_string_leaf_rejected(self):
        with self.assertRaises(ValueError):
            flatten({"group": {"n": 1}})

    def test_collision_rejected(self):
        with self.assertRaises(ValueError):
            unflatten({"group.one": "a", "group": "b"})


class PlaceholderTests(unittest.TestCase):
    def test_simple_and_icu_leading_argument(self):
        self.assertEqual(placeholder_names("Write {subject} at {count}"), {"subject", "count"})
        self.assertEqual(placeholder_names("{count, plural, one {# item} other {# items}}"), {"count"})
        self.assertEqual(tag_names("Read the <link>changelog</link> on <num>{n}</num>"), {"link", "num"})
        self.assertEqual(tag_names("a < b and c > d"), set())

    def test_translator_may_reorder(self):
        english = "Write about {subject}"
        chinese = "{subject} 怎么写"
        self.assertEqual(placeholder_names(english), placeholder_names(chinese))


class ExportTests(unittest.TestCase):
    def setUp(self):
        self.en = {"roadmap": {"title": "Roadmap", "sub": "Build plan"}, "home": {"hero": "Hello"}}

    def test_statuses(self):
        locale = {"roadmap": {"title": "路线图", "sub": "构建计划"}}
        hashes = {
            "roadmap.title": source_hash("Roadmap"),
            "roadmap.sub": source_hash("An older English sentence"),
        }
        rows = export_rows(flatten(self.en), flatten(locale), hashes)
        statuses = {row["key"]: row["status"] for row in rows}
        self.assertEqual(statuses, {"roadmap.title": "translated", "roadmap.sub": "stale", "home.hero": "new"})

    def test_group_filter_and_context(self):
        rows = export_rows(
            flatten(self.en),
            {},
            {},
            groups={"roadmap"},
            context={"roadmap.title": "Page title"},
        )
        self.assertEqual([row["key"] for row in rows], ["roadmap.title", "roadmap.sub"])
        self.assertEqual(rows[0]["context"], "Page title")


class ValidationTests(unittest.TestCase):
    def setUp(self):
        self.en = flatten({"roadmap": {"one": "Hello {name}", "two": "Two"}})
        self.existing = {}

    def test_valid_rows_pass(self):
        rows = [{"key": "roadmap.one", "translation": "你好 {name}"}, {"key": "roadmap.two", "translation": ""}]
        self.assertEqual(validate_import(self.en, self.existing, rows), [])

    def test_placeholder_missing(self):
        rows = [{"key": "roadmap.one", "translation": "你好"}]
        problems = validate_import(self.en, self.existing, rows)
        self.assertEqual(len(problems), 1)
        self.assertIn("{name}", problems[0])

    def test_placeholder_renamed(self):
        rows = [{"key": "roadmap.one", "translation": "你好 {nome}"}]
        problems = validate_import(self.en, self.existing, rows)
        self.assertEqual(len(problems), 2)  # missing {name} + unexpected {nome}

    def test_rich_tag_missing(self):
        en = flatten({"roadmap": {"lede": "Read the <link>changelog</link>."}})
        rows = [{"key": "roadmap.lede", "translation": "阅读更新日志。"}]
        problems = validate_import(en, {}, rows)
        self.assertEqual(len(problems), 1)
        self.assertIn("<link>", problems[0])

    def test_rich_tag_renamed_or_extra(self):
        en = flatten({"roadmap": {"lede": "Read the <link>changelog</link>."}})
        rows = [{"key": "roadmap.lede", "translation": "阅读<链接>更新日志</链接><b>。</b>"}]
        problems = validate_import(en, {}, rows)
        joined = "\n".join(problems)
        self.assertIn("missing tag(s) <link>", joined)
        self.assertIn("unexpected tag(s) <b>", joined)

    def test_rich_tag_translation_preserved_passes(self):
        en = flatten({"roadmap": {"lede": "Read the <link>changelog</link>."}})
        rows = [{"key": "roadmap.lede", "translation": "阅读<link>更新日志</link>。"}]
        self.assertEqual(validate_import(en, {}, rows), [])

    def test_unknown_duplicate_and_orphan(self):
        rows = [
            {"key": "roadmap.one", "translation": "一"},
            {"key": "roadmap.one", "translation": "二"},
            {"key": "roadmap.nope", "translation": "x"},
        ]
        problems = validate_import(self.en, {"home.gone": "旧"}, rows)
        joined = "\n".join(problems)
        self.assertIn("duplicate key", joined)
        self.assertIn("unknown key", joined)
        self.assertIn("orphan key", joined)


class MergeTests(unittest.TestCase):
    def setUp(self):
        self.en = flatten({"roadmap": {"one": "Hello {name}", "two": "Two"}})

    def test_empty_never_erases(self):
        merged, hashes, stats = merge_import(self.en, {"roadmap.one": "你好 {name}"}, {"roadmap.one": source_hash("Hello {name}")}, [{"key": "roadmap.one", "translation": ""}])
        self.assertEqual(merged, {"roadmap.one": "你好 {name}"})
        self.assertEqual(stats["skipped_empty"], 1)

    def test_edit_records_current_english_hash(self):
        merged, hashes, stats = merge_import(self.en, {}, {}, [{"key": "roadmap.one", "translation": "你好 {name}"}])
        self.assertEqual(merged["roadmap.one"], "你好 {name}")
        self.assertEqual(hashes["roadmap.one"], source_hash("Hello {name}"))
        self.assertEqual(stats["added"], 1)

    def test_unchanged_backfills_missing_hash(self):
        merged, hashes, stats = merge_import(self.en, {"roadmap.one": "你好 {name}"}, {}, [{"key": "roadmap.one", "translation": "你好 {name}"}])
        self.assertEqual(stats["unchanged"], 1)
        self.assertEqual(hashes["roadmap.one"], source_hash("Hello {name}"))

    def test_english_changed_is_stale_until_reimported(self):
        hashes = {"roadmap.one": source_hash("Old English")}
        rows = export_rows(self.en, {"roadmap.one": "你好 {name}"}, hashes)
        self.assertEqual(next(row for row in rows if row["key"] == "roadmap.one")["status"], "stale")
        # The translator edits it, so import re-stamps the hash.
        merged, new_hashes, _ = merge_import(self.en, {"roadmap.one": "你好 {name}"}, hashes, [{"key": "roadmap.one", "translation": "你好啊 {name}"}])
        rows = export_rows(self.en, merged, new_hashes)
        self.assertEqual(next(row for row in rows if row["key"] == "roadmap.one")["status"], "translated")


class RealCatalogSanity(unittest.TestCase):
    def test_english_catalog_is_well_formed(self):
        catalog = read_json(EN_PATH)
        flat = load_flat(EN_PATH)
        self.assertGreaterEqual(len(flat), 800)
        self.assertIn("roadmap", catalog)
        for key, value in flat.items():
            self.assertTrue(value.strip(), f"{key} is empty")
            self.assertNotIn("\n", value, f"{key} contains a newline")

    def test_write_atomic_replaces(self):
        from i18n_catalog import write_text_atomic

        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "x.json"
            write_text_atomic(target, "one\n")
            write_text_atomic(target, "two\n")
            self.assertEqual(target.read_text(encoding="utf-8"), "two\n")
            self.assertEqual(sorted(p.name for p in Path(directory).iterdir()), ["x.json"])


if __name__ == "__main__":
    unittest.main()
