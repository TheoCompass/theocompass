#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flaggedTargets, isCardItem } from '../lib/render.js';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
function parseArgs(argv) {
  const out = { json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') out.json = true;
    else if (arg === '--exclude') out.exclude = (argv[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (arg === '--before') out.before = Date.parse(argv[++i] ?? '');
    else if (arg === '--since') out.since = Date.parse(argv[++i] ?? '');
    else if (arg === '--sessions') out.sessions = resolve(argv[++i] ?? '');
    else if (arg === '--reviews') out.reviews = resolve(argv[++i] ?? '');
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return out;
}
export function collectSessionMetrics({ sessions, exclude = [], before, since } = {}) {
  const dir = sessions ?? join(homedir(), '.dsh', 'sessions', `--${ROOT.slice(1).replaceAll('/', '-')}--`);
  const result = {
    ok: true,
    sessionsDir: dir,
    sessions: 0,
    steps: 0,
    tokens: { input: 0, output: 0, cacheRead: 0, total: 0 },
    toolCalls: 0,
    toolCallsByName: {},
  };
  if (!existsSync(dir)) return { ...result, ok: false, error: `session log directory not found: ${dir}` };
  for (const name of readdirSync(dir)) {
    if (exclude.some((ex) => name.includes(ex))) continue;
    const file = join(dir, name, 'session.v4.jsonl.zstd');
    if (!existsSync(file)) continue;
    let raw;
    try {
      raw = execFileSync('zstd', ['-dc', file], { maxBuffer: 1 << 30 }).toString('utf8');
    } catch {
      continue;
    }
    if (!raw.includes('tc_authoring')) continue;
    let steps = 0;
    let last = 0;
    const calls = {};
    const tokens = { input: 0, output: 0, cacheRead: 0, total: 0 };
    for (const line of raw.split('\n')) {
      if (!line) continue;
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        continue;
      }
      const data = event?.data ?? {};
      if (event?.type === 'assistant/message') {
        steps += 1;
        last = Math.max(last, event.time ?? 0);
        const usage = data.usage ?? {};
        tokens.input += usage.inputTokens ?? 0;
        tokens.output += usage.outputTokens ?? 0;
        tokens.cacheRead += usage.cacheReadTokens ?? 0;
        tokens.total += usage.totalTokens ?? 0;
      } else if (event?.type === 'tool/call' && data.name) {
        calls[data.name] = (calls[data.name] ?? 0) + 1;
      }
    }
    if (before !== undefined && Number.isFinite(before) && last > before) continue;
    if (since !== undefined && Number.isFinite(since) && last < since) continue;
    result.sessions += 1;
    result.steps += steps;
    for (const key of Object.keys(tokens)) result.tokens[key] += tokens[key];
    for (const [tool, count] of Object.entries(calls)) {
      result.toolCalls += count;
      result.toolCallsByName[tool] = (result.toolCallsByName[tool] ?? 0) + count;
    }
  }
  return result;
}
export function collectReviewMetrics({ reviews } = {}) {
  const dir = reviews ?? join(ROOT, '.theocompass', 'authoring');
  const result = {
    ok: true,
    reviewsDir: dir,
    files: 0,
    reviews: 0,
    items: 0,
    cards: 0,
    cardsByReason: { judgment: 0, ruleError: 0 },
    listed: 0,
    legacyUnscored: 0,
    decisions: { implement: 0, notImplement: 0, pending: 0 },
    autoApproved: 0,
  };
  if (!existsSync(dir)) return { ...result, ok: false, error: `review store not found: ${dir}` };
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    if (!statSync(join(dir, file)).isFile()) continue;
    let review;
    try {
      review = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    } catch {
      continue;
    }
    if (!review?.phase || !Array.isArray(review.items)) continue;
    result.files += 1;
    result.reviews += 1;
    const flagged = flaggedTargets(review);
    for (const item of review.items) {
      result.items += 1;
      if (isCardItem(item, flagged)) {
        result.cards += 1;
        if (Number.isInteger(item.score) && item.score >= 7) result.cardsByReason.judgment += 1;
        else result.cardsByReason.ruleError += 1;
      } else {
        result.listed += 1;
        if (!Number.isInteger(item.score)) result.legacyUnscored += 1;
      }
      if (item.decision === 'implement') result.decisions.implement += 1;
      else if (item.decision === 'not_implement') result.decisions.notImplement += 1;
      else result.decisions.pending += 1;
      if (item.auto === true) result.autoApproved += 1;
    }
  }
  return result;
}
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : String(n));
const pct = (part, whole) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : 'n/a');
export function runMetrics(options = {}) {
  const sessions = collectSessionMetrics(options);
  const reviews = collectReviewMetrics(options);
  if (options.json) {
    process.stdout.write(`${JSON.stringify({ sessions, reviews }, null, 2)}\n`);
    return { sessions, reviews };
  }
  console.log('Authoring workflow metrics');
  console.log('');
  console.log('Session cost (sessions that used the authoring workflow)');
  if (!sessions.ok) console.log(`  skipped: ${sessions.error}`);
  else {
    console.log(`  sessions:      ${fmt(sessions.sessions)}`);
    console.log(`  model steps:   ${fmt(sessions.steps)}   (assistant turns, averaged ${fmt(Math.round(sessions.steps / Math.max(1, sessions.sessions)))}/session)`);
    console.log(`  output tokens: ${fmt(sessions.tokens.output)}   (averaged ${fmt(Math.round(sessions.tokens.output / Math.max(1, sessions.sessions)))}/session)`);
    console.log(`  total tokens:  ${fmt(sessions.tokens.total)}   (input ${fmt(sessions.tokens.input)} + cache read ${fmt(sessions.tokens.cacheRead)} + output)`);
    console.log(`  tool calls:    ${fmt(sessions.toolCalls)}${sessions.toolCallsByName.bash !== undefined ? `   (bash ${fmt(sessions.toolCallsByName.bash)})` : ''}`);
    const authoringTools = Object.entries(sessions.toolCallsByName).filter(([name]) => name.startsWith('tc_authoring'));
    if (authoringTools.length > 0) {
      console.log(`  tc_authoring_*: ${fmt(authoringTools.reduce((sum, [, n]) => sum + n, 0))}`);
    }
  }
  console.log('');
  console.log('Review load (exception-based card rule)');
  if (!reviews.ok) console.log(`  skipped: ${reviews.error}`);
  else {
    console.log(`  reviews: ${fmt(reviews.reviews)}   items: ${fmt(reviews.items)}   (${fmt(reviews.files)} files)`);
    console.log(`  cards:   ${fmt(reviews.cards)} (${pct(reviews.cards, reviews.items)}) = ${fmt(reviews.cardsByReason.judgment)} judgment score 7-10 + ${fmt(reviews.cardsByReason.ruleError)} rule-error flagged`);
    console.log(`  listed:  ${fmt(reviews.listed)} (${pct(reviews.listed, reviews.items)}) auto-approved on submit; unscored legacy listed: ${fmt(reviews.legacyUnscored)}`);
    console.log(`  decisions: implement ${fmt(reviews.decisions.implement)}, not implement ${fmt(reviews.decisions.notImplement)}, pending ${fmt(reviews.decisions.pending)}; auto-approved ${fmt(reviews.autoApproved)}`);
  }
  return { sessions, reviews };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runMetrics(parseArgs(process.argv.slice(2)));
}
