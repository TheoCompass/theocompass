/**
 * The enumerated values the master exports actually use.
 *
 * These are the observed labels, not guesses: a typo such as `Salvation`
 * (instead of `Salvation issue`) is reported rather than silently accepted.
 *
 * This module is the single definition. `plugins/theocompass-validator/lib/schema.js`
 * keeps its historical exports for the plugin's public shape, but the rule
 * logic reads the sets from here.
 *
 * @module @theocompass/rules/labels
 */

import { didYouMean } from './text.js';

/** Certainty labels present in the master exports (blank = unanswered). */
export const CERTAINTY_LABELS = Object.freeze([
  'Certain',
  'Pretty Sure',
  'Leaning',
  'Not Sure',
]);

/** Tolerance labels present in the master exports (blank = unanswered). */
export const TOLERANCE_LABELS = Object.freeze([
  'Discerning',
  'Charitable',
  'Extremely Accepting',
  'Opposed',
  'Salvation issue',
]);

/**
 * The twelve canonical axis keys, in workbook order.
 *
 * The full axis table (with header aliases) stays in the validator's
 * `schema.js`; this list is the key set the admin form's read-only preview and
 * the Worker use, so a missing column is detectable without that module.
 */
export const AXIS_KEYS = Object.freeze([
  'Theol_Cons_Lib',
  'Social_Cons_Lib',
  'Counter_Pro_Modern',
  'Super_Nat',
  'Cult_Sep_Eng',
  'Cleric_Egal',
  'Div_Hum_Agency',
  'Commun_Indiv',
  'Liturg_Spont',
  'Sacram_Funct',
  'Literal_Crit',
  'Intellect_Exper',
]);

/** The allowed label sets, keyed the way `validateDenomination` takes them. */
export const ALLOWED_LABELS = Object.freeze({
  certainty: CERTAINTY_LABELS,
  tolerance: TOLERANCE_LABELS,
});

/**
 * Whether an `is_active` value means the row is active.
 * @param {unknown} value Raw cell (D1 stores 0/1, exports store "1"/"true").
 * @returns {boolean} Active flag.
 */
export function isActive(value) {
  const flag = String(value ?? '').trim().toLowerCase();
  return flag === 'true' || flag === '1' || flag === 'yes' || flag === 'y' || flag === 't';
}

/**
 * Rule: certainty and tolerance values use the allowed labels.
 *
 * A pair left entirely blank means "not answered" and produces no findings; a
 * value left blank while its sibling is set means a missing judgement.
 *
 * @param {string} questionId Question the judgement belongs to.
 * @param {string} certainty Raw certainty value (already trimmed by the caller
 *   when it comes from a table).
 * @param {string} tolerance Raw tolerance value.
 * @returns {Array<{suffix: 'Certainty' | 'Tolerance', rule: string, message: string}>}
 *   Findings, in certainty-then-tolerance column order.
 */
export function judgementErrors(questionId, certainty, tolerance) {
  const certaintyValue = String(certainty ?? '').trim();
  const toleranceValue = String(tolerance ?? '').trim();
  if (certaintyValue === '' && toleranceValue === '') return [];

  /** @type {Array<{suffix: 'Certainty' | 'Tolerance', rule: string, message: string}>} */
  const findings = [];

  if (certaintyValue === '') {
    findings.push({
      suffix: 'Certainty',
      rule: 'certainty_allowed',
      message: `certainty is empty while ${questionId} has a tolerance; use one of ${CERTAINTY_LABELS.join(', ')}`,
    });
  } else if (!CERTAINTY_LABELS.includes(certaintyValue)) {
    findings.push({
      suffix: 'Certainty',
      rule: 'certainty_allowed',
      message: `unknown certainty ${JSON.stringify(certaintyValue)}; allowed: ${CERTAINTY_LABELS.join(', ')}.${didYouMean(certaintyValue, CERTAINTY_LABELS)}`,
    });
  }

  if (toleranceValue === '') {
    findings.push({
      suffix: 'Tolerance',
      rule: 'tolerance_allowed',
      message: `tolerance is empty while ${questionId} has a certainty; use one of ${TOLERANCE_LABELS.join(', ')}`,
    });
  } else if (!TOLERANCE_LABELS.includes(toleranceValue)) {
    findings.push({
      suffix: 'Tolerance',
      rule: 'tolerance_allowed',
      message: `unknown tolerance ${JSON.stringify(toleranceValue)}; allowed: ${TOLERANCE_LABELS.join(', ')}.${didYouMean(toleranceValue, TOLERANCE_LABELS)}`,
    });
  }

  return findings;
}
