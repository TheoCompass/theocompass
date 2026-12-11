-- 0009_source_refs.sql
--
-- Provenance for the admin surfaces: one row per source a record (or one field
-- of it, or one answer option's scoring) was taken from.
--
-- This table is USER DATA, not seed data: generate_sql_seed.py never writes it
-- and reset.sql never drops it, so a re-seed leaves every citation in place.
-- See the header of reset.sql.

CREATE TABLE source_refs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_name TEXT NOT NULL,
  row_id TEXT NOT NULL,
  field_name TEXT,
  citation_text TEXT NOT NULL,
  url TEXT,
  retrieved_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_source_refs_row ON source_refs(table_name, row_id);
