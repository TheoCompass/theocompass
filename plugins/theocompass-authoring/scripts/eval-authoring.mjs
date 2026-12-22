#!/usr/bin/env node
/**
 * Golden eval for the TheoCompass authoring rule engine (shared/rules/authoring.js).
 *
 * Two deterministic suites:
 *   1. Detection — one seeded bad fixture for every authoring rule id; the engine
 *      must report that exact rule id. A rule renamed, dropped or silently
 *      weakened fails the eval.
 *   2. Corpus replay — every review in .theocompass/authoring (when present) is
 *      re-checked with the same per-item engine the plugin runs at save time;
 *      any error-level finding fails.
 *
 * Usage: node scripts/eval-authoring.mjs [--json]
 * Exit code 0 when both suites pass, 1 otherwise.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkAuthoringItems,
  checkDenominationItems,
  checkDenominationState,
  checkHiddenItems,
  checkQuestionContentState,
} from '../../../shared/rules/authoring.js';
import { AXIS_KEYS } from '../../../shared/rules/labels.js';

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
const item = (target, value) => ({ target, value });
const axisItem = (value, axis = AXIS_KEYS[0]) => ({ target: `axis:${axis}`, value });
const scoring = (a, b) => [
  { option_id: 'A1', score: a },
  { option_id: 'A2', score: b },
];

/** All authoring rule ids the engine is expected to produce. */
export const RULE_IDS = [
  'authoring_answer_incomplete',
  'authoring_answer_label_cited',
  'authoring_answer_option_unknown',
  'authoring_answer_uncited',
  'authoring_answer_text_length',
  'authoring_axis_all_tied',
  'authoring_axis_n_a_mismatch',
  'authoring_axis_target',
  'authoring_description_length',
  'authoring_founded_year_format',
  'authoring_hidden_option_coverage',
  'authoring_hidden_value',
  'authoring_hidden_value_shape',
  'authoring_hidden_zero',
  'authoring_label_length',
  'authoring_members_inactive',
  'authoring_members_value',
  'authoring_option_count',
  'authoring_option_score_value',
  'authoring_region_words',
  'authoring_silence_pair',
  'authoring_split_evidence',
  'authoring_technical_word',
  'certainty_allowed',
  'tolerance_allowed',
  'denomination_family_known',
  'denomination_question_exists',
  'active_description_empty',
];

const baseDenom = {
  denomination: { name: 'X', family: 'Restorationist', description: 'A short description.', is_active: false },
  questions: [{ id: 'Q1', options: [{ id: 'O1' }, { id: 'O2' }] }],
};
const denomRow = (over = {}) => ({
  question_id: 'Q1',
  answer_text: 'One view',
  certainty: 'Certain',
  tolerance: 'Charitable',
  option_ids: ['O1'],
  ...over,
});
const baseContent = {
  full_text: 'Which statement fits best?',
  options: [
    { id: 'A1', answer_text: 'A short answer', description: 'A short description.', theological_label: 'Label' },
    { id: 'A2', answer_text: 'Another answer', description: 'Another description.', theological_label: 'Label two' },
  ],
};

/**
 * Seeded bad fixture per rule id. Each thunk returns the findings the engine
 * reports for that one bad input.
 * @type {Record<string, () => Array<{rule: string}>>}
 */
export const SEEDS = {
  authoring_answer_incomplete: () =>
    checkDenominationState({ ...baseDenom, answers: [denomRow({ certainty: '' })] }),
  authoring_answer_label_cited: () =>
    checkAuthoringItems('denomination-data', [
      {
        target: 'answer:Q1:certainty',
        value: 'Certain',
        sources: [{ title: 'Denominational statement', url: 'https://example.org/s' }],
      },
    ]),
  authoring_answer_option_unknown: () =>
    checkDenominationState({ ...baseDenom, answers: [denomRow({ option_ids: ['O9'] })] }),
  authoring_answer_uncited: () =>
    checkAuthoringItems('denomination-data', [
      { target: 'answer:Q1:answer_text', value: 'One view', sources: [{ title: 'Rule §3.3' }] },
    ]),
  authoring_answer_text_length: () =>
    checkAuthoringItems('question-content', [item('option:Q_A01:answer_text', words(16))]),
  authoring_axis_all_tied: () => checkHiddenItems([axisItem({ hidden: 55, scoring: scoring(40, 40) })]),
  authoring_axis_n_a_mismatch: () => checkHiddenItems([axisItem({ hidden: 'N/A', scoring: scoring(0, 'N/A') })]),
  authoring_axis_target: () => checkHiddenItems([axisItem({ hidden: 5, scoring: scoring(20, 80) }, 'Nope')]),
  authoring_description_length: () =>
    checkAuthoringItems('question-content', [item('option:Q_A01:description', words(36))]),
  authoring_founded_year_format: () =>
    checkAuthoringItems('denomination-data', [item('denomination:founded_year', '1534-1540')]),
  authoring_hidden_option_coverage: () =>
    checkHiddenItems([
      axisItem({ hidden: 50, scoring: [{ option_id: 'A1', score: 20 }] }),
      axisItem({ hidden: 30, scoring: scoring(20, 70) }, AXIS_KEYS[1]),
    ]),
  authoring_hidden_value: () => checkHiddenItems([axisItem({ hidden: 'abc', scoring: scoring(20, 80) })]),
  authoring_hidden_value_shape: () => checkHiddenItems([axisItem(50)]),
  authoring_hidden_zero: () => checkHiddenItems([axisItem({ hidden: 0, scoring: scoring(20, 80) })]),
  authoring_label_length: () =>
    checkAuthoringItems('question-content', [item('option:Q_A01:theological_label', words(5))]),
  authoring_members_inactive: () =>
    checkDenominationState({
      ...baseDenom,
      denomination: { ...baseDenom.denomination, est_members_global: 1000 },
      answers: [],
    }),
  authoring_members_value: () =>
    checkAuthoringItems('denomination-data', [item('denomination:est_members_global', 'many')]),
  authoring_option_count: () => checkQuestionContentState({ ...baseContent, options: [baseContent.options[0]] }),
  authoring_option_score_value: () => checkHiddenItems([axisItem({ hidden: 55, scoring: scoring(120, 80) })]),
  authoring_region_words: () =>
    checkAuthoringItems('denomination-data', [item('denomination:region_origin', 'one two three four five')]),
  authoring_silence_pair: () =>
    checkDenominationState({
      ...baseDenom,
      answers: [denomRow({ answer_text: '', option_ids: [], certainty: 'Leaning', tolerance: 'Discerning' })],
    }),
  authoring_split_evidence: () =>
    checkDenominationItems([item('answer:Q1:option_ids', ['O1', 'O2'])]),
  authoring_technical_word: () =>
    checkAuthoringItems('question-content', [item('option:Q_A01:answer_text', 'Transubstantiation is the change')]),
  certainty_allowed: () => checkDenominationState({ ...baseDenom, answers: [denomRow({ certainty: 'Pretty sure' })] }),
  tolerance_allowed: () => checkDenominationState({ ...baseDenom, answers: [denomRow({ tolerance: 'Bogus' })] }),
  denomination_family_known: () =>
    checkDenominationState({
      ...baseDenom,
      denomination: { ...baseDenom.denomination, family: 'Nope' },
      answers: [],
      families: ['Restorationist'],
    }),
  denomination_question_exists: () => checkDenominationState({ ...baseDenom, answers: [denomRow({ question_id: 'Q9' })] }),
  active_description_empty: () =>
    checkDenominationState({
      ...baseDenom,
      denomination: { ...baseDenom.denomination, is_active: true, description: '' },
      answers: [],
    }),
};

/**
 * Run the detection suite: every rule id must be covered by a seed and the
 * seed must produce that rule id.
 * @returns {{ok: boolean, rules: Array<{rule: string, caught: boolean, findings: number}>}}
 */
export function runDetection() {
  const rules = RULE_IDS.map((rule) => {
    const seed = SEEDS[rule];
    if (typeof seed !== 'function') return { rule, caught: false, findings: 0, reason: 'no seed fixture' };
    const findings = seed() ?? [];
    return {
      rule,
      caught: findings.some((f) => f?.rule === rule),
      findings: findings.length,
    };
  });
  const ok = rules.every((r) => r.caught);
  return { ok, rules };
}

/**
 * Replay every locally stored review with the per-item rule engine.
 * @returns {{ok: boolean, present: boolean, reviews: number, items: number, errors: Array<object>, warnings: number}}
 */
export function runCorpusReplay() {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.theocompass', 'authoring');
  if (!existsSync(dir)) return { ok: true, present: false, reviews: 0, items: 0, errors: [], warnings: 0 };
  let reviews = 0;
  let items = 0;
  let warnings = 0;
  const errors = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    let review;
    try {
      review = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    } catch {
      continue;
    }
    if (!review?.phase || !Array.isArray(review.items)) continue;
    reviews += 1;
    items += review.items.length;
    for (const finding of checkAuthoringItems(review.phase, review.items)) {
      if (finding.severity === 'error') errors.push({ file, ...finding });
      else warnings += 1;
    }
  }
  return { ok: errors.length === 0, present: true, reviews, items, errors, warnings };
}

/**
 * @param {{json?: boolean}} options `json: true` prints the machine-readable result.
 * @returns {{ok: boolean, detection: object, corpus: object}}
 */
export function runEval({ json = false } = {}) {
  const detection = runDetection();
  const corpus = runCorpusReplay();
  const ok = detection.ok && corpus.ok;
  if (json) {
    process.stdout.write(`${JSON.stringify({ ok, detection, corpus }, null, 2)}\n`);
  } else {
    const caught = detection.rules.filter((r) => r.caught).length;
    process.stdout.write(`Detection: ${caught}/${RULE_IDS.length} rules caught by their seeded bad fixture\n`);
    for (const r of detection.rules.filter((x) => !x.caught)) {
      process.stdout.write(`  MISSED ${r.rule} (${r.reason ?? `${r.findings} finding(s), none under this rule`})\n`);
    }
    if (corpus.present) {
      process.stdout.write(
        `Corpus replay: ${corpus.reviews} reviews, ${corpus.items} items, ${corpus.errors.length} error finding(s), ${corpus.warnings} warning(s)\n`,
      );
      for (const e of corpus.errors.slice(0, 20)) {
        process.stdout.write(`  ERROR ${e.file} [${e.rule}] ${e.target}: ${e.message}\n`);
      }
    } else {
      process.stdout.write('Corpus replay: .theocompass/authoring not present — skipped\n');
    }
    process.stdout.write(`${ok ? 'PASS' : 'FAIL'} eval-authoring\n`);
  }
  return { ok, detection, corpus };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { ok } = runEval({ json: process.argv.includes('--json') });
  process.exitCode = ok ? 0 : 1;
}
