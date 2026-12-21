#!/usr/bin/env node
/**
 * Print the dsh-ui checklist card for one saved review as JSON on stdout.
 *
 * Usage: node scripts/render-checklist.mjs <taskKey> [--out file.json]
 *
 * The agent passes the output to validate_dsh_ui and emits the validated
 * fence. Exception-based review: only judgment items (score 7-10) and items
 * targeted by a hard deterministic rule error carry the decision and comment
 * controls; every other item appears only in a compact plain list and is
 * auto-approved as Implement on submission (unless the overall note is
 * non-empty). The submit action is `save_<sanitized taskKey>`; its `fields`
 * carry `d_<key>` (decision) and `c_<key>` (comment) plus `review_note`.
 * Answer-scoring tables show the answer text from the answer matrix CSV.
 * A question-hidden card is one axis: its dimension weight plus its full
 * answer-scoring table, decided together as a single item.
 */
import { writeFile } from 'node:fs/promises';
import { readReview, reviewPath } from '../lib/store.js';
import { buildChecklistSpec } from '../lib/render.js';
import { loadAnswerTexts } from '../lib/answer-text.js';

const args = process.argv.slice(2);
const taskKey = args[0];
if (!taskKey) {
  console.error('usage: node scripts/render-checklist.mjs <taskKey> [--out file.json]');
  process.exit(2);
}
const outIdx = args.indexOf('--out');
const outFile = outIdx >= 0 ? args[outIdx + 1] : null;
const cwd = process.cwd();
const review = await readReview(cwd, taskKey);
if (review === null) {
  console.error(`no review at ${reviewPath(cwd, taskKey)} — call tc_authoring_begin first`);
  process.exit(1);
}

const answerTexts = await loadAnswerTexts(cwd);
const spec = buildChecklistSpec(review, { answerTexts });
const json = JSON.stringify(spec);
if (outFile) {
  await writeFile(outFile, json, 'utf8');
  console.error(`wrote ${outFile} (${review.items.length} items)`);
} else {
  process.stdout.write(json);
}
