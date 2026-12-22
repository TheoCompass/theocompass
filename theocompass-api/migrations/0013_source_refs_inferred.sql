-- 0013_source_refs_inferred.sql
--
-- Provenance needs one more bit: an inferred stance has no written source, so
-- its reference carries the basis in citation_text, no URL, and is flagged so
-- the public page can say "Inferred" instead of presenting it as a citation
-- (docs/DATA_AUTHORING_RULES.md §3.3). Existing rows are written sources.

ALTER TABLE source_refs ADD COLUMN is_inferred INTEGER NOT NULL DEFAULT 0;
