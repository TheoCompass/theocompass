-- reset.sql
--
-- Clears the ten reference tables before a seed. It never drops a table:
-- migrations/0011_reference_schema.sql owns the schema, so a DROP here would
-- delete columns a migration added while D1 still records that migration as
-- applied (exactly how 0010's answer_option_id/answer_option_ids were lost on
-- every seed before 2026-12-12).
--
-- USER DATA is never touched by this file or by generate_sql_seed.py:
--   source_refs, feedback, issue_reports, quiz_events, roadmap_items,
--   roadmap_votes, roadmap_comments
-- A re-seed therefore leaves every citation, report and vote in place.
--
-- Child tables first; D1 declares no foreign keys, so the order is for
-- determinism only.

DELETE FROM denomination_selected_options;
DELETE FROM denomination_answers;
DELETE FROM denomination_compass_coordinates;
DELETE FROM answer_scoring;
DELETE FROM hidden_dimensions;
DELETE FROM answer_options;
DELETE FROM questions;
DELETE FROM denominations;
DELETE FROM denomination_families;
DELETE FROM app_meta;
