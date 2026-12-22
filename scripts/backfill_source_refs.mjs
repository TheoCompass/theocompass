#!/usr/bin/env node
/**
 * Backfill public citations (source_refs) from an already-approved authoring
 * review. Reviews recorded before citations were persisted on apply still carry
 * their sources in the review JSON; this script sends the same rows the apply
 * path would send, and skips any citation the admin API already stores, so it
 * is safe to run more than once.
 *
 * Usage:
 *   node scripts/backfill_source_refs.mjs [--task-key <taskKey>] [--dry-run]
 *
 * The admin base/code come from the same settings as apply (THEOCOMPASS_API_BASE,
 * THEOCOMPASS_ADMIN_CODE; loopback defaults to the local wrangler dev API).
 * Local D1 is the intended target; a non-loopback base is refused unless
 * --remote is passed explicitly.
 */
import { readReview } from '../plugins/theocompass-authoring/lib/store.js';
import { sourceRowsFromItems } from '../plugins/theocompass-authoring/lib/apply.js';
import { createAdminClient, isLocalBaseUrl, resolveAdminConfig } from '../plugins/theocompass-authoring/lib/admin-client.js';
import { parseTaskKey, taskKeyOf } from '../plugins/theocompass-authoring/lib/checklist.js';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const allowRemote = args.includes('--remote');
const keyIndex = args.indexOf('--task-key');
const rawKey = keyIndex >= 0 ? args[keyIndex + 1] : 'denomination-data:quick:DENOM_001';

const parsed = parseTaskKey(rawKey);
if (!parsed.ok) {
  console.error(`Invalid --task-key: ${parsed.error}`);
  process.exit(2);
}
const taskKey = taskKeyOf(parsed.phase, parsed.id, parsed.scope);
const review = await readReview(process.cwd(), taskKey);
if (review === null) {
  console.error(`No review exists for "${taskKey}".`);
  process.exit(2);
}

const approved = (review.items ?? []).filter((item) => item.decision === 'implement');
const rows = sourceRowsFromItems(review.phase, review.id, approved);
if (rows.length === 0) {
  console.log(`No citations to backfill on ${taskKey} (${approved.length} approved item(s) checked).`);
  process.exit(0);
}

const admin = resolveAdminConfig({}, process.env);
if (!admin.hasAdminCode) {
  console.error('THEOCOMPASS_ADMIN_CODE is not set, so citations cannot be written.');
  process.exit(2);
}
if (!isLocalBaseUrl(admin.baseUrl) && !allowRemote) {
  console.error(
    `Refusing to write citations to non-loopback API ${admin.baseUrl} without --remote (production writes need explicit authorization).`,
  );
  process.exit(2);
}
const client = createAdminClient({ baseUrl: admin.baseUrl, adminCode: admin.adminCode });

const stored = new Set();
const pairs = new Map();
for (const row of rows) pairs.set(`${row.table_name}\u0000${row.row_id}`, { table: row.table_name, row: row.row_id });
for (const pair of pairs.values()) {
  const got = await client.request(
    'GET',
    `/api/admin/source-refs?table=${encodeURIComponent(pair.table)}&row=${encodeURIComponent(pair.row)}`,
  );
  if (!got.ok) {
    console.error(`Could not read stored citations for ${pair.table} ${pair.row}: ${got.error ?? 'unknown error'}`);
    process.exit(1);
  }
  for (const ref of Array.isArray(got.body?.refs) ? got.body.refs : []) {
    stored.add(
      [
        ref.table_name,
        ref.row_id,
        ref.field_name ?? '',
        String(ref.citation_text ?? '').trim(),
        String(ref.url ?? '').trim(),
        ref.is_inferred === true || ref.is_inferred === 1 ? 1 : 0,
      ].join('\u0000'),
    );
  }
}
const identity = (row) =>
  [row.table_name, row.row_id, row.field_name ?? '', row.citation_text, row.url ?? '', row.is_inferred].join('\u0000');
const missing = rows.filter((row) => !stored.has(identity(row)));

const counts = {};
for (const row of rows) {
  const label = `${row.table_name}${row.field_name ? `:${row.field_name}` : ''}`;
  counts[label] = (counts[label] ?? 0) + 1;
}
const breakdown = Object.entries(counts)
  .map(([label, count]) => `${label}=${count}`)
  .join(', ');

if (dryRun) {
  console.log(`Dry run on ${taskKey}: ${rows.length} citation(s) planned (${breakdown}); ${rows.length - missing.length} already stored, ${missing.length} to POST. Nothing written.`);
  process.exit(0);
}

let written = 0;
for (const row of missing) {
  const sent = await client.request('POST', '/api/admin/source-refs', row);
  if (!sent.ok) {
    console.error(
      `Stopped after ${written} citation(s): the admin API rejected ${row.table_name} ${row.row_id} (${row.field_name ?? 'whole row'}): ` +
        JSON.stringify(sent.errors ?? sent.error ?? sent.status),
    );
    process.exit(1);
  }
  written += 1;
}
console.log(
  `Backfilled ${written} citation(s) for ${taskKey} (${rows.length} in review, ${rows.length - missing.length} already stored). Breakdown: ${breakdown}.`,
);
