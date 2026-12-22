#!/usr/bin/env node
/**
 * Blind verification packets for the authoring workflow (v2).
 *
 * A fresh-context verifier must judge WITHOUT seeing the drafter's reasoning or
 * attention scores. `buildVerifierPacket` produces exactly what such a session
 * may receive: for every carded item its target, label, before → value, its
 * cited evidence, and (for answers) the question context from the cached brief.
 * Rationale, score, comment, decision and auto flags are stripped.
 *
 * Usage:
 *   node scripts/verifier-packet.mjs <review-path|taskKey> [--all] [--out <file>]
 *   node scripts/verifier-packet.mjs <review-path|taskKey> --apply <verdicts.json>
 *
 * Verdict file format:
 *   { "verdicts": [ { "key": "<item key>", "verdict": "implement" | "not_implement", "reason": "..." } ] }
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { flaggedTargets, isCardItem } from '../lib/render.js';

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(SCRIPT), '../../..');

export const VERIFIER_INSTRUCTIONS = [
  'You are an independent verifier for TheoCompass authoring data.',
  'You see only the proposed change, the evidence the drafter cited and the question context. You do NOT see the drafter\'s reasoning or attention score.',
  'For each item decide independently whether the proposed value is accurate, well-sourced and consistent with the evidence, or whether it must be rejected.',
  'Be sceptical: a citation that does not actually support the claim, a stance stronger than its evidence allows, or an answer text that outruns its sources is a reason to reject.',
  'Return strict JSON: {"verdicts":[{"key":"<item key>","verdict":"implement"|"not_implement","reason":"one short sentence"}]} covering every item exactly once.',
].join('\n');

/** Resolve a review file from a path or a taskKey. */
export function reviewPathFor(root, target) {
  if (existsSync(target)) return target;
  if (isAbsolute(target) && existsSync(target)) return target;
  if (target.includes(':')) {
    const [phase, ...rest] = target.split(':');
    if (phase === 'denomination-data' && rest.length === 2) {
      return join(root, '.theocompass/authoring', `denomination-data_${rest[0]}_${rest[1]}.json`);
    }
    if ((phase === 'question-content' || phase === 'question-hidden') && rest.length >= 1) {
      return join(root, '.theocompass/authoring', `${phase}_${rest[rest.length - 1]}.json`);
    }
  }
  return join(root, '.theocompass/authoring', target);
}

/** Candidate brief paths for a taskKey (the cached slice, else the full record). */
export function briefPathFor(root, taskKey) {
  const parts = String(taskKey).split(':');
  const dir = join(root, '.theocompass/authoring/briefs');
  if (parts[0] === 'denomination-data' && parts.length === 3) {
    return [
      join(dir, `denomination-data_${parts[1]}_${parts[2]}.json`),
      join(dir, `denomination-data_all_${parts[2]}.json`),
    ];
  }
  if (parts[0] === 'question-content' || parts[0] === 'question-hidden') {
    return [join(dir, `${parts[0]}_${parts[1]}.json`)];
  }
  return [];
}

function questionContext(brief, questionId) {
  const qs = brief?.record?.questions ?? brief?.questions;
  if (!Array.isArray(qs)) return null;
  const q = qs.find((x) => x?.id === questionId);
  if (!q) return null;
  return {
    id: q.id,
    text: q.full_text ?? q.text ?? q.question_text ?? '',
    options: Array.isArray(q.options)
      ? q.options.map((o) => ({ id: o.id, answer_text: o.answer_text, label: o.theological_label ?? null }))
      : [],
  };
}

/**
 * Build the blind packet a fresh verifier session may see.
 * @param {object} review saved review JSON
 * @param {object|null} brief cached brief JSON (optional; adds question context)
 * @param {{all?: boolean}} options all=true includes every item, default only cards
 */
export function buildVerifierPacket(review, brief = null, options = {}) {
  const flagged = flaggedTargets(review);
  const items = (review.items ?? []).filter((item) => options.all === true || isCardItem(item, flagged));
  return {
    taskKey: review.taskKey,
    phase: review.phase,
    scope: review.scope ?? null,
    instructions: VERIFIER_INSTRUCTIONS,
    items: items.map((item) => {
      const target = String(item.target ?? '');
      const entry = {
        key: item.key,
        target,
        label: item.label,
        before: item.before,
        value: item.value,
        evidence: Array.isArray(item.sources) ? item.sources.map((s) => ({ ...s })) : [],
      };
      if (target.startsWith('answer:') && brief) {
        const question = questionContext(brief, target.split(':')[1]);
        if (question) entry.question = question;
      }
      return entry;
    }),
  };
}

/** Normalise a verdicts file/array into a Map key → {verdict, reason}. */
export function readVerdicts(raw) {
  const list = Array.isArray(raw) ? raw : raw?.verdicts;
  if (!Array.isArray(list)) throw new Error('verdicts must be an array or {verdicts:[...]}');
  const map = new Map();
  for (const v of list) {
    if (!v || typeof v.key !== 'string') throw new Error('every verdict needs a string key');
    if (v.verdict !== 'implement' && v.verdict !== 'not_implement') {
      throw new Error(`verdict for ${v.key} must be "implement" or "not_implement"`);
    }
    if (map.has(v.key)) throw new Error(`duplicate verdict for ${v.key}`);
    map.set(v.key, { verdict: v.verdict, reason: typeof v.reason === 'string' ? v.reason : '' });
  }
  return map;
}

/**
 * Compare verifier verdicts with the review's recorded decisions.
 * @param {{items: Array<{key: string, target: string, label?: string}>}} packet
 * @param {object|Array} verdictsRaw
 * @param {object} review
 */
export function scoreVerdicts(packet, verdictsRaw, review) {
  const verdicts = readVerdicts(verdictsRaw);
  const byKey = new Map((review.items ?? []).map((i) => [i.key, i]));
  const counts = {
    agreedImplement: 0,
    agreedReject: 0,
    overturnToReject: 0,
    approveDissent: 0,
    undecidedReviewer: 0,
  };
  const overrides = [];
  let missing = 0;
  const packetKeys = new Set();
  for (const item of packet.items) {
    packetKeys.add(item.key);
    const v = verdicts.get(item.key);
    if (!v) {
      missing += 1;
      continue;
    }
    const reviewer = byKey.get(item.key)?.decision;
    if (reviewer !== 'implement' && reviewer !== 'not_implement') {
      counts.undecidedReviewer += 1;
    } else if (reviewer === 'implement' && v.verdict === 'implement') counts.agreedImplement += 1;
    else if (reviewer === 'not_implement' && v.verdict === 'not_implement') counts.agreedReject += 1;
    else if (reviewer === 'implement' && v.verdict === 'not_implement') {
      counts.overturnToReject += 1;
      overrides.push({ key: item.key, target: item.target, reviewer, verifier: v.verdict, reason: v.reason });
    } else {
      counts.approveDissent += 1;
      overrides.push({ key: item.key, target: item.target, reviewer, verifier: v.verdict, reason: v.reason });
    }
  }
  const extra = [...verdicts.keys()].filter((k) => !packetKeys.has(k));
  const decided = packet.items.length - missing - counts.undecidedReviewer;
  return {
    taskKey: packet.taskKey,
    items: packet.items.length,
    missing,
    extraVerdicts: extra,
    counts,
    agreement: decided > 0 ? (counts.agreedImplement + counts.agreedReject) / decided : null,
    overrides,
  };
}

const pct = (x) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`);

function main(argv) {
  const args = { target: null, out: null, all: false, apply: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--all') args.all = true;
    else if (a === '--out') args.out = resolve(argv[++i] ?? '');
    else if (a === '--apply') args.apply = resolve(argv[++i] ?? '');
    else if (!a.startsWith('--')) args.target = a;
  }
  if (!args.target) {
    console.error('Usage: node scripts/verifier-packet.mjs <review-path|taskKey> [--all] [--out <file>] | --apply <verdicts.json>');
    return 1;
  }
  const reviewPath = reviewPathFor(ROOT, args.target);
  if (!existsSync(reviewPath)) {
    console.error(`Review not found: ${reviewPath}`);
    return 1;
  }
  const review = JSON.parse(readFileSync(reviewPath, 'utf8'));
  if (args.apply) {
    if (!existsSync(args.apply)) {
      console.error(`Verdicts not found: ${args.apply}`);
      return 1;
    }
    const packet = buildVerifierPacket(review, null, { all: false });
    const verdicts = JSON.parse(readFileSync(args.apply, 'utf8'));
    const result = scoreVerdicts(packet, verdicts, review);
    console.log(`Blind verification — ${result.taskKey}`);
    console.log(`  cards ${result.items}, missing verdicts ${result.missing}, extra verdicts ${result.extraVerdicts.length}`);
    console.log(`  agreed implement ${result.counts.agreedImplement}, agreed reject ${result.counts.agreedReject}, overturned to reject ${result.counts.overturnToReject}, approved dissent ${result.counts.approveDissent}`);
    console.log(`  agreement with reviewer: ${pct(result.agreement)}`);
    for (const o of result.overrides) console.log(`  - ${o.target}: reviewer=${o.reviewer} verifier=${o.verifier} — ${o.reason}`);
    if (result.missing > 0 || result.extraVerdicts.length > 0) return 1;
    return 0;
  }
  let brief = null;
  for (const briefPath of briefPathFor(ROOT, review.taskKey)) {
    if (!existsSync(briefPath)) continue;
    try {
      brief = JSON.parse(readFileSync(briefPath, 'utf8'));
      break;
    } catch {
      brief = null;
    }
  }
  const packet = buildVerifierPacket(review, brief, { all: args.all });
  const text = `${JSON.stringify(packet, null, 2)}\n`;
  const out = args.out ?? join(ROOT, '.theocompass/verifier', `${String(review.taskKey).replace(/[^a-zA-Z0-9._-]+/g, '_')}.packet.json`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, text);
  console.log(`Wrote blind verifier packet: ${out} (${packet.items.length} items, ${text.length} chars)`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
