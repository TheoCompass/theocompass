#!/usr/bin/env node
// Review-efficiency bench (v2, read-only): measures the saved reviews in
// .theocompass/authoring and shows what the sparse save protocol removes from
// the model output. No file is written; no network call is made.
//
// Usage: node scripts/review-bench.mjs [--json]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cwd = process.env.THEOCOMPASS_CWD || path.resolve(__dirname, '../../..');
const dir = path.join(cwd, '.theocompass', 'authoring');
const asJson = process.argv.includes('--json');

function filesIn(folder, out = []) {
  if (!fs.existsSync(folder)) return out;
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) filesIn(full, out);
    else if (entry.name.endsWith('.json')) out.push(full);
  }
  return out;
}

function words(text) {
  return String(text ?? '').trim() === '' ? 0 : String(text).trim().split(/\s+/).length;
}

const rows = [];
for (const file of filesIn(dir)) {
  let review;
  try {
    review = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    continue;
  }
  if (!Array.isArray(review?.items) || review.items.length === 0) continue;
  const items = review.items;
  const auto = items.filter((i) => i.auto === true);
  const changed = items.filter((i) => i.kind === 'change');
  const cited = items.filter((i) => Array.isArray(i.sources) && i.sources.length > 0);
  const cards = items.filter((i) => Number.isInteger(i.score) && i.score >= 7);
  // What a sparse model would have had to emit: every non-auto item, with the
  // unchanged value omitted for keeps.
  const proposals = items
    .filter((i) => i.auto !== true)
    .map((i) => {
      const p = { target: i.target, rationale: i.rationale };
      if (i.kind === 'change') p.value = i.value;
      if (Array.isArray(i.sources) && i.sources.length > 0) p.sources = i.sources;
      if (i.score !== undefined) p.score = i.score;
      if (i.label && i.label !== i.target) p.label = i.label;
      return p;
    });
  const fullChars = JSON.stringify(items).length;
  const sparseChars = JSON.stringify(proposals).length;
  rows.push({
    review: path.relative(dir, file),
    items: items.length,
    auto: auto.length,
    changes: changed.length,
    cited: cited.length,
    cards: cards.length,
    avgRationaleWords: Number((items.reduce((s, i) => s + words(i.rationale), 0) / items.length).toFixed(1)),
    fullChars,
    sparseChars,
    savedPct: fullChars === 0 ? 0 : Number((100 * (1 - sparseChars / fullChars)).toFixed(1)),
  });
}

const totals = rows.reduce(
  (t, r) => ({
    reviews: t.reviews + 1,
    items: t.items + r.items,
    auto: t.auto + r.auto,
    changes: t.changes + r.changes,
    cited: t.cited + r.cited,
    cards: t.cards + r.cards,
    fullChars: t.fullChars + r.fullChars,
    sparseChars: t.sparseChars + r.sparseChars,
  }),
  { reviews: 0, items: 0, auto: 0, changes: 0, cited: 0, cards: 0, fullChars: 0, sparseChars: 0 },
);
const savedPct = totals.fullChars === 0 ? 0 : Number((100 * (1 - totals.sparseChars / totals.fullChars)).toFixed(1));

if (asJson) {
  console.log(JSON.stringify({ totals: { ...totals, savedPct }, reviews: rows }, null, 2));
} else {
  console.log(`Saved reviews in ${dir}: ${totals.reviews}`);
  console.log(`Items: ${totals.items} (auto-kept ${totals.auto}, changes ${totals.changes}, cited ${totals.cited}, cards ${totals.cards})`);
  console.log(`Checklist JSON emitted by the model: ${totals.fullChars} chars`);
  console.log(`Sparse proposals the model would emit: ${totals.sparseChars} chars (${savedPct}% smaller)`);
  for (const r of rows) {
    console.log(`  ${r.review}: ${r.items} items, ${r.changes} changes, ${r.auto} auto, ${r.sparseChars}/${r.fullChars} chars (${r.savedPct}%)`);
  }
}
