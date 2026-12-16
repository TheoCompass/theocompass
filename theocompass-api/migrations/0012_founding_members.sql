-- Founding-member signup list (demand capture before accounts and payment
-- exist on the site).
--
-- One row per email, canonicalised to lowercase by the Worker before insert.
-- `email` is UNIQUE, so a second signup from the same address is a no-op and
-- the endpoint can answer with the same success shape every time. `source`
-- records which form it came from ('home' or 'results'), `locale` is the
-- page's language at signup time, and nothing else is collected: no IP, no
-- user agent, no cookie. The list is never joined to quiz results.
--
-- Reading the list goes through the admin-gated GET /api/founding-members.
-- Like the other user tables, `reset.sql` drops reference tables only, so a
-- `data:sync-remote` re-seed keeps every signup.
--
-- Apply with:
--   npm run db:migrate-local
--   npm run db:migrate-remote

CREATE TABLE IF NOT EXISTS founding_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  locale TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_founding_members_created ON founding_members (created_at);
