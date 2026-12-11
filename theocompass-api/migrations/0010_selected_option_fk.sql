-- 0010: normalize denomination_selected_options onto answer_options.id.
--
-- The table published a denormalised answer_text, which drifts whenever an
-- option text changes (slice 5 measured 565/5032 unmatched matrix cells; every
-- one of them was a valid ", "-joined multi-select stored as one cell). The
-- reference below is the source of truth from now on; answer_text stays as a
-- display column until a later migration drops it.
--
-- Backfill rules, identical to shared/rules/answers.js:
--   * whole cell equals one option               -> answer_option_id
--   * cell is a ", "/"; "-joined concatenation    -> answer_option_ids (JSON array)
--   * anything else                               -> both NULL (genuine no-match)
--
-- denomination_selected_options survives a re-seed because
-- scripts/generate_sql_seed.py no longer drops it: the seeder creates the
-- five-column shape, DELETEs the rows, and re-runs the backfill between the
-- BEGIN/END markers below after every seed. reset.sql is a full wipe and is NOT
-- what preservation rests on -- do not cite it. On a fresh database 0010 must
-- run before seed.sql: the seeder's CREATE already carries these columns, so
-- these ALTERs would be a duplicate-column error if the seed ran first.
--
-- The two CREATE IF NOT EXISTS statements are only a bootstrap for an empty
-- database: the vitest worker applies migrations to a blank D1 before each test
-- file seeds its own tables, and production has had both tables since seed.sql
-- first ran. They are no-ops wherever the tables already exist. On a database
-- that predates this migration the ALTERs add the two columns; on a database the
-- seeder has already rebuilt, this file only runs the backfill.

CREATE TABLE IF NOT EXISTS answer_options (
  id TEXT PRIMARY KEY,
  question_id TEXT,
  answer_text TEXT,
  theological_label TEXT,
  description TEXT
);

CREATE TABLE IF NOT EXISTS denomination_selected_options (
  denomination_id TEXT,
  question_id TEXT,
  answer_text TEXT
);

ALTER TABLE denomination_selected_options ADD COLUMN answer_option_id TEXT;
ALTER TABLE denomination_selected_options ADD COLUMN answer_option_ids TEXT;

CREATE INDEX IF NOT EXISTS idx_dso_option ON denomination_selected_options(answer_option_id);

-- BEGIN BACKFILL_SELECTED_OPTIONS
-- scripts/generate_sql_seed.py extracts this block verbatim and re-runs it after
-- every seed; do not duplicate it there, and do not edit one copy alone.

-- Exact single matches: the whole cell (trimmed) is one option's text.
UPDATE denomination_selected_options
SET answer_option_id = (
  SELECT o.id
    FROM answer_options o
   WHERE o.question_id = denomination_selected_options.question_id
     AND trim(o.answer_text) = trim(denomination_selected_options.answer_text)
)
WHERE trim(COALESCE(answer_text, '')) <> ''
  AND EXISTS (
    SELECT 1 FROM answer_options o
     WHERE o.question_id = denomination_selected_options.question_id
       AND trim(o.answer_text) = trim(denomination_selected_options.answer_text)
  );

-- Joined multi-select matches: consume the cell left to right, taking one option
-- text plus the separator that follows it (", " or "; "); only a walk that ends
-- exactly at the end of the cell and visited at least two options counts.
-- This block is also fed to `wrangler d1 execute --file` by the seed pipeline.
-- Its splitter treats " CASE " / " BEGIN " as a compound-statement start and
-- only accepts "END;" or "END " as the end, so a CASE ending in "END)" or
-- "END," swallows the rest of the file into one statement (SQLITE_TOOBIG).
-- Keep this block free of those two keywords.
UPDATE denomination_selected_options AS d
SET answer_option_ids = (
  WITH RECURSIVE cell(rid, qid, txt) AS (
    SELECT d.rowid, d.question_id, trim(d.answer_text)
  ),
  walk(rid, qid, txt, pos, ids) AS (
    SELECT rid, qid, txt, 0, json('[]') FROM cell
    UNION ALL
    SELECT
      w.rid,
      w.qid,
      w.txt,
      w.pos + length(o.txt)
        + (w.pos + length(o.txt) < length(w.txt))
          * (1 + (substr(w.txt, w.pos + length(o.txt) + 1, 2) IN (', ', '; '))),
      json_insert(w.ids, '$[#]', o.id)
    FROM walk w
    JOIN (
      SELECT question_id AS qid, id, trim(answer_text) AS txt FROM answer_options
    ) o ON o.qid = w.qid
    WHERE w.pos < length(w.txt)
      AND substr(w.txt, w.pos + 1, length(o.txt)) = o.txt
      AND (
        w.pos + length(o.txt) = length(w.txt)
        OR substr(w.txt, w.pos + length(o.txt) + 1, 2) IN (', ', '; ')
      )
  )
  SELECT MIN(ids)
    FROM walk
   WHERE pos = length(txt) AND json_array_length(ids) > 1
)
WHERE d.answer_option_id IS NULL
  AND trim(COALESCE(d.answer_text, '')) <> '';

-- Report (visible when the file is run through `wrangler d1 execute --file`).
SELECT
  COUNT(*) AS rows_total,
  SUM(answer_option_id IS NOT NULL) AS single_match,
  SUM(answer_option_ids IS NOT NULL) AS joined_match,
  SUM(answer_option_id IS NULL AND answer_option_ids IS NULL) AS no_match
FROM denomination_selected_options;

-- END BACKFILL_SELECTED_OPTIONS
