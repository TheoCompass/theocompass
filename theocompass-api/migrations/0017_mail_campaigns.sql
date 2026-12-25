-- Founding-member update emails: campaigns, per-recipient delivery ledger, and
-- unsubscribe list. These tables are user data, not reference data: reset.sql
-- lists only the seed tables, so a `data:sync-remote` re-seed keeps every
-- campaign, every delivery record, and every unsubscribe.
--
-- A campaign snapshots the founder list at creation time. Each recipient row
-- is claimed ('pending' -> 'sending') before the send call, so a retry or a
-- duplicated request never mails the same address twice for one campaign.
-- `mail_unsubscribes` is keyed by the lowercase email; future campaigns exclude
-- it and pending rows for that email are flipped to 'unsubscribed'.
--
-- Apply with:
--   npm run db:migrate-local
--   npm run db:migrate-remote

CREATE TABLE IF NOT EXISTS mail_campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS mail_campaign_recipients (
  campaign_id INTEGER NOT NULL,
  founding_member_id INTEGER NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  message_id TEXT,
  error TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (campaign_id, founding_member_id)
);

CREATE INDEX IF NOT EXISTS idx_mail_campaign_recipients_email
  ON mail_campaign_recipients (email);

CREATE TABLE IF NOT EXISTS mail_unsubscribes (
  email TEXT PRIMARY KEY,
  unsubscribed_at TEXT NOT NULL DEFAULT (datetime('now')),
  campaign_id INTEGER
);
