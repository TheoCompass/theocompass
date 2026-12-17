#!/usr/bin/env node
/**
 * Print the dsh-ui checklist card for one saved review as JSON on stdout.
 *
 * Usage: node scripts/render-checklist.mjs <taskKey> [--out file.json]
 *
 * The agent passes the output to validate_dsh_ui and emits the validated
 * fence. Every card shows the item's review-attention score (0-10, higher =
 * read more closely) so the reviewer can skim low scores and dwell on high
 * ones. The submit action is `save_<sanitized taskKey>`; its `fields` carry
 * `d_<key>` (decision) and `c_<key>` (comment) plus `review_note`.
 */
import { writeFile } from 'node:fs/promises';
import { readReview, reviewPath } from '../lib/store.js';
import { phaseInfo } from '../lib/checklist.js';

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

/** Sanitize a key into a field id fragment. */
const san = (key) => key.replace(/[^A-Za-z0-9]+/g, '_');

/** One-line source list for a card footer. */
const sourcesText = (sources) =>
  (sources ?? [])
    .map((source) => {
      if (typeof source === 'string') return source;
      if (!source) return '';
      return source.url ? `${source.title} (${source.url})` : source.title;
    })
    .filter(Boolean)
    .join('; ');

/** Review-attention band label for a score. */
const band = (score) => {
  if (!Number.isInteger(score)) return 'unscored';
  if (score >= 7) return 'read closely and decide';
  if (score >= 4) return 'quick check';
  return 'safe to skim';
};

const info = phaseInfo(review.phase);
const counts = { change: 0, keep: 0, high: 0 };
for (const item of review.items) {
  if (item.kind === 'keep') counts.keep += 1;
  else counts.change += 1;
  if (Number.isInteger(item.score) && item.score >= 7) counts.high += 1;
}

const items = [];
items.push({
  type: 'text',
  content:
    `${review.items.length} pieces of data: ${counts.change} ${counts.change === 1 ? 'CHANGE' : 'CHANGEs'} (proposed changes) and ` +
    `${counts.keep} unchanged (KEEP). ${counts.high} ${counts.high === 1 ? 'item needs' : 'items need'} a close read (score 7-10). ` +
    'Nothing is written to the database until you finish and ask me to apply.',
  size: 'body',
});
items.push({
  type: 'text',
  content:
    'Review score /10 (shown on each card; higher = look closer): 7-10 read closely and decide · 4-6 quick check · 0-3 safe to skim. ' +
    'Implement = accept the proposal (for KEEP: keep the current value). Not implement = reject it. ' +
    'A comment can stand alone: fill in any comment box with an instruction such as "verify this claim" or "replace with ...".',
  size: 'muted',
});

for (const item of review.items) {
  const kind = item.kind === 'keep' ? 'KEEP' : 'CHANGE';
  const score = Number.isInteger(item.score) ? `${item.score}/10 — ${band(item.score)}` : 'unscored';
  const pairs =
    item.kind === 'change'
      ? [
          { key: 'Current', value: String(item.before ?? '') },
          { key: 'Proposed', value: String(item.value ?? '') },
        ]
      : [{ key: 'Value (kept)', value: String(item.value ?? '') }];
  const body = [
    { type: 'keyvalue', pairs: [{ key: 'Review score', value: score }] },
    { type: 'keyvalue', pairs },
  ];
  body.push({ type: 'text', content: `Why: ${item.rationale ?? ''}`, size: 'body' });
  const sources = sourcesText(item.sources);
  if (sources) body.push({ type: 'text', content: `Sources: ${sources}`, size: 'caption', tone: 'muted' });
  if (item.comment) body.push({ type: 'text', content: `Your previous comment: ${item.comment}`, size: 'caption', tone: 'muted' });
  body.push({
    type: 'textarea',
    label: 'Your comment (optional) — e.g. verify this claim, or write the replacement you want',
    placeholder: 'Leave blank if you have no comment',
    rows: 2,
    value: item.comment ?? '',
    id: `c_${san(item.key)}`,
  });
  body.push({
    type: 'segmented-control',
    options: ['Implement', 'Not implement'],
    label: 'Your decision',
    id: `d_${san(item.key)}`,
  });
  items.push({ type: 'card', title: `${kind} · ${item.label ?? item.key} · score ${score}`, items: body });
}

items.push({
  type: 'textarea',
  label: 'Overall note (optional)',
  placeholder: 'Anything that applies to the whole checklist',
  rows: 2,
  value: review.note ?? '',
  id: 'review_note',
});
items.push({
  type: 'submit',
  label: 'Save decisions & comments',
  action: `save_${san(taskKey)}`,
});

const spec = {
  title: `${review.id} · ${info ? info.title : review.phase} — review checklist`,
  gap: 12,
  items,
};
const json = JSON.stringify(spec);
if (outFile) {
  await writeFile(outFile, json, 'utf8');
  console.error(`wrote ${outFile} (${review.items.length} items)`);
} else {
  process.stdout.write(json);
}
