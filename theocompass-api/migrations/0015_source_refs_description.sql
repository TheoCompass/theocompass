-- 0015_source_refs_description.sql
-- Per-answer source note: a short (15-25 word) explanation of what the
-- cited source says (or why the stance is inferred) and how it supports
-- this particular answer. It is not a replacement for citation_text.

ALTER TABLE source_refs ADD COLUMN description TEXT NOT NULL DEFAULT '';
