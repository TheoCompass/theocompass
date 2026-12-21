#!/usr/bin/env node
/**
 * Print the merged, paginated dsh-ui view of an authoring batch as JSON.
 *
 * Usage:
 *   node scripts/render-batch.mjs <batchId> [--out overview.json]
 *   node scripts/render-batch.mjs <batchId> --page N [--out page.json]
 *
 * Without --page the batch overview is printed (one row per entity with its
 * derived status). With --page N one review page is printed: the page holds as
 * many complete entity checklists as fit under the 200-node dsh-ui cap (an
 * entity checklist is never split across pages). Entities whose checklist has
 * no pending items (already decided/applied) are left off the page, so a
 * re-render after a decision only shows what is still open. Each entity's
 * field ids are prefixed e<index>_ (the batch-wide index, stable across
 * re-renders) and the page has one submit action
 * `save_batch_<sanitized batchId>`; pass that action's fields to
 * `tc_authoring_batch_decide`.
 */
import { writeFile } from 'node:fs/promises';
import { readBatch, readReview, batchPath } from '../lib/store.js';
import { buildBatchOverviewSpec, buildBatchPages } from '../lib/render.js';
import { loadAnswerTexts } from '../lib/answer-text.js';
import { batchEntryStatus } from '../lib/batch.js';

const args = process.argv.slice(2);
const batchId = args[0];
if (!batchId) {
  console.error('usage: node scripts/render-batch.mjs <batchId> [--page N] [--out file.json]');
  process.exit(2);
}
const outIdx = args.indexOf('--out');
const outFile = outIdx >= 0 ? args[outIdx + 1] : null;
const pageIdx = args.indexOf('--page');
const pageArg = pageIdx >= 0 ? Number(args[pageIdx + 1]) : null;
const cwd = process.cwd();
const batch = await readBatch(cwd, batchId).catch(() => null);
if (batch === null) {
  console.error(`no batch at ${batchPath(cwd, batchId)} — call tc_authoring_batch_begin first`);
  process.exit(1);
}

const reviewsByKey = {};
for (const entity of batch.entities) {
  const review = await readReview(cwd, entity.taskKey);
  if (review !== null) reviewsByKey[entity.taskKey] = review;
}

let spec;
if (pageArg !== null) {
  if (!Number.isInteger(pageArg) || pageArg < 1) {
    console.error('--page must be a 1-based page number');
    process.exit(2);
  }
  const answerTexts = await loadAnswerTexts(cwd);
  const built = buildBatchPages(batch, reviewsByKey, { answerTexts });
  const page = built.pages[pageArg - 1];
  if (!page) {
    console.error(`batch ${batchId} has ${built.pages.length} review page(s); page ${pageArg} does not exist.`);
    process.exit(1);
  }
  spec = page.spec;
  console.error(`page ${page.page}/${built.pages.length}: ${page.taskKeys.join(', ')} (${built.pages.length} page(s) total)`);
} else {
  const entries = batch.entities.map((entity) => ({
    taskKey: entity.taskKey,
    id: entity.id,
    ...batchEntryStatus(entity, reviewsByKey[entity.taskKey] ?? null),
  }));
  spec = buildBatchOverviewSpec(batch, entries);
}

const json = JSON.stringify(spec);
if (outFile) {
  await writeFile(outFile, json, 'utf8');
  console.error(`wrote ${outFile}`);
} else {
  process.stdout.write(json);
}
