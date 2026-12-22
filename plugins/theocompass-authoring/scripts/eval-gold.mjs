#!/usr/bin/env node
/**
 * Gold-set accuracy evaluator for denomination reviews (v2).
 *
 * Compares a candidate review (saved .theocompass/authoring review JSON, e.g.
 * a pilot run) against hand-reviewed gold fixtures under fixtures/gold.
 * It measures:
 *   - profile field accuracy (denomination:*)
 *   - answer stance accuracy: certainty, tolerance and option_ids per answer
 *   - answer text exact match after normalisation + average token Jaccard
 * A `not_implement` item contributes its `before` value; pending and
 * implemented items contribute their proposed `value`.
 *
 * Usage:
 *   node scripts/eval-gold.mjs [--review <path>] [--gold <dir|file>] [--json] [--min-stance 0.8]
 * Exit code 0 when scored; 1 when the review or gold cannot be read, or when
 * --min-stance is given and stance accuracy is below it.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(SCRIPT), '../../..');
const GOLD_DIR = join(ROOT, 'plugins/theocompass-authoring/fixtures/gold');

/** Canonical JSON for value comparison (object keys sorted, arrays kept in order). */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

/** Lowercase, fold quotes/punctuation, collapse whitespace. */
export function normaliseText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[.,;:!?"'()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Jaccard similarity over word sets (0..1). */
export function tokenSimilarity(a, b) {
  const wa = new Set(normaliseText(a).split(' ').filter(Boolean));
  const wb = new Set(normaliseText(b).split(' ').filter(Boolean));
  if (wa.size === 0 && wb.size === 0) return 1;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared += 1;
  return shared / (wa.size + wb.size - shared);
}

/** The value a candidate review actually proposes/lands. */
export function effectiveValue(item) {
  return item.decision === 'not_implement' ? item.before : item.value;
}

/** Field category for a target. */
export function fieldOf(target) {
  if (target.startsWith('denomination:')) return 'profile';
  if (target.startsWith('answer:')) {
    const field = target.split(':')[2];
    if (field === 'certainty' || field === 'tolerance' || field === 'option_ids') return field;
    if (field === 'answer_text') return 'answer_text';
  }
  return 'other';
}

/** Read all gold fixtures from a directory or a single JSON file. */
export function loadGold(dirOrFile = GOLD_DIR) {
  const files = [];
  if (existsSync(dirOrFile) && statSync(dirOrFile).isFile()) files.push(dirOrFile);
  else if (existsSync(dirOrFile)) {
    for (const name of readdirSync(dirOrFile).sort()) {
      if (name.endsWith('.json')) files.push(join(dirOrFile, name));
    }
  }
  const golds = [];
  for (const file of files) {
    let gold;
    try {
      gold = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      continue;
    }
    if (!gold?.taskKey || !Array.isArray(gold.items)) continue;
    golds.push({ file, gold });
  }
  return golds;
}

/** Pick the gold fixture matching a review's taskKey. */
export function findGold(review, golds) {
  const hit = golds.find((g) => g.gold.taskKey === review.taskKey);
  return hit ? hit.gold : null;
}

/**
 * Score one candidate review against one gold fixture.
 * @param {object} review saved review JSON
 * @param {object} gold gold fixture JSON
 */
export function scoreReview(review, gold) {
  const goldItems = new Map(gold.items.map((i) => [i.target, i]));
  const candItems = new Map((review.items ?? []).map((i) => [i.target, i]));
  const diffs = [];
  const byField = {};
  for (const cat of ['profile', 'answer_text', 'certainty', 'tolerance', 'option_ids', 'other']) {
    byField[cat] = { total: 0, matched: 0 };
  }
  let matched = 0;
  let compared = 0;
  let missing = 0;
  let similaritySum = 0;
  let textCount = 0;
  const stanceQuestions = new Map();
  for (const g of gold.items) {
    const cat = fieldOf(g.target);
    const bucket = byField[cat];
    bucket.total += 1;
    const c = candItems.get(g.target);
    if (!c) {
      missing += 1;
      if (cat === 'certainty' || cat === 'tolerance' || cat === 'option_ids') {
        const q = g.target.split(':')[1];
        if (!stanceQuestions.has(q)) stanceQuestions.set(q, { ok: true });
        stanceQuestions.get(q).ok = false;
      }
      diffs.push({ target: g.target, status: 'missing', gold: g.value });
      continue;
    }
    compared += 1;
    const candidate = effectiveValue(c);
    let same;
    if (cat === 'answer_text') {
      same = normaliseText(candidate) === normaliseText(g.value);
      similaritySum += tokenSimilarity(candidate, g.value);
      textCount += 1;
    } else {
      same = canonical(candidate) === canonical(g.value);
    }
    if (same) {
      matched += 1;
      bucket.matched += 1;
    } else {
      diffs.push({ target: g.target, status: 'diff', gold: g.value, candidate });
    }
    if (cat === 'certainty' || cat === 'tolerance' || cat === 'option_ids') {
      const q = g.target.split(':')[1];
      if (!stanceQuestions.has(q)) stanceQuestions.set(q, { ok: true });
      if (!same) stanceQuestions.get(q).ok = false;
    }
  }
  let stances = 0;
  let stancesMatched = 0;
  for (const { ok } of stanceQuestions.values()) {
    stances += 1;
    if (ok) stancesMatched += 1;
  }
  const extraTargets = [...candItems.keys()].filter((t) => !goldItems.has(t));
  const ratio = (part, whole) => (whole > 0 ? part / whole : null);
  return {
    taskKey: gold.taskKey ?? review.taskKey,
    goldItems: gold.items.length,
    candidateItems: (review.items ?? []).length,
    compared,
    matched,
    missing,
    accuracy: ratio(matched, gold.items.length),
    byField: Object.fromEntries(
      Object.entries(byField).map(([k, v]) => [k, { ...v, accuracy: ratio(v.matched, v.total) }]),
    ),
    stance: { questions: stances, matched: stancesMatched, accuracy: ratio(stancesMatched, stances) },
    textSimilarity: ratio(similaritySum, textCount),
    extraTargets,
    diffs,
  };
}

const pct = (x) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`);

export function formatReport(result) {
  const lines = [];
  lines.push(`Gold set: ${result.taskKey}`);
  lines.push(
    `  items    ${result.matched}/${result.goldItems} (${pct(result.accuracy)})  missing ${result.missing}  extra ${result.extraTargets.length}`,
  );
  for (const key of ['profile', 'certainty', 'tolerance', 'option_ids', 'answer_text']) {
    const b = result.byField[key];
    if (b.total > 0) lines.push(`  ${key.padEnd(11)} ${b.matched}/${b.total} (${pct(b.accuracy)})`);
  }
  lines.push(
    `  stance   ${result.stance.matched}/${result.stance.questions} full stances exact (${pct(result.stance.accuracy)})`,
  );
  lines.push(`  text similarity (token Jaccard avg): ${result.textSimilarity === null ? 'n/a' : result.textSimilarity.toFixed(3)}`);
  if (result.diffs.length > 0) {
    lines.push(`  differences (${result.diffs.length}):`);
    for (const d of result.diffs.slice(0, 40)) {
      lines.push(
        `    - ${d.target}: gold=${JSON.stringify(d.gold)} candidate=${JSON.stringify(d.candidate)}${d.status === 'missing' ? ' [missing]' : ''}`,
      );
    }
    if (result.diffs.length > 40) lines.push(`    ... ${result.diffs.length - 40} more (use --json)`);
  }
  return lines.join('\n');
}

function main(argv) {
  const args = { review: join(ROOT, '.theocompass/authoring/denomination-data_quick_DENOM_001.json'), gold: GOLD_DIR, json: false, minStance: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') args.json = true;
    else if (a === '--review') args.review = resolve(argv[++i] ?? '');
    else if (a === '--gold') args.gold = resolve(argv[++i] ?? '');
    else if (a === '--min-stance') args.minStance = Number(argv[++i]);
  }
  if (!existsSync(args.review)) {
    console.error(`Review not found: ${args.review}`);
    return 1;
  }
  let review;
  try {
    review = JSON.parse(readFileSync(args.review, 'utf8'));
  } catch (error) {
    console.error(`Cannot read review: ${error.message}`);
    return 1;
  }
  const golds = loadGold(args.gold);
  if (golds.length === 0) {
    console.error(`No gold fixtures found under ${args.gold}`);
    return 1;
  }
  const gold = findGold(review, golds);
  if (!gold) {
    console.error(`No gold fixture for taskKey ${review.taskKey}`);
    return 1;
  }
  const result = scoreReview(review, gold);
  if (args.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else console.log(formatReport(result));
  if (args.minStance !== null && Number.isFinite(args.minStance)) {
    if (result.stance.accuracy === null || result.stance.accuracy < args.minStance) {
      console.error(`Stance accuracy ${pct(result.stance.accuracy)} is below the required ${pct(args.minStance)}`);
      return 1;
    }
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
