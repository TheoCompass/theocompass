-- 0014_source_refs_strength.sql
--
-- Certainty caps are judged against the strength of the answer's citations
-- (docs/DATA_AUTHORING_RULES.md §3.3). Record that strength on every source
-- reference: primary official document, strong/credible/contested secondary
-- scholarship, or an inferred basis. Rows written before this column are
-- credible secondary sources unless they were already flagged inferred.

ALTER TABLE source_refs ADD COLUMN source_strength TEXT NOT NULL DEFAULT 'secondary';
UPDATE source_refs SET source_strength = 'inferred' WHERE is_inferred = 1;
