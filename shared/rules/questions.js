/**
 * The question rules: metadata plus its answer options.
 *
 * A question is the unit the quiz shows. This module validates the part the
 * admin editor owns in slice 2: the question text, its category, its priority,
 * its three mode flags, and the answer options with their pairing to
 * `answer_scoring`. The 12-axis scoring vectors themselves are edited in
 * slice 3; an option whose vector is still all zeros is a *warning*, not an
 * error, so the draft state can be saved and worked through.
 *
 * Errors block the save (HTTP 422). Warnings never do; the form renders them
 * next to the errors, and the list page counts them.
 *
 * @module @theocompass/rules/questions
 */

import { AXIS_NOT_APPLICABLE, AXIS_NUMBER, axisValueError } from './axes.js';
import { AXIS_KEYS } from './labels.js';
import { answerScoringPairingError } from './pairing.js';
import { didYouMean, fail, preview } from './text.js';

/** The three mode flags, in display order. */
export const MODE_FLAGS = ['include_quick', 'include_standard', 'include_deep'];

/**
 * @typedef {{id?: string, answer_text?: string | null,
 *   theological_label?: string | null, description?: string | null,
 *   scoring?: Record<string, number | string | null> | null}} QuestionOption
 *
 * @typedef {{id?: string, category_code?: string | null, full_text?: string | null,
 *   priority_score?: number | string | null, include_quick?: unknown,
 *   include_standard?: unknown, include_deep?: unknown,
 *   display_order_quick?: number | string | null,
 *   display_order_standard?: number | string | null,
 *   display_order_deep?: number | string | null,
 *   options?: QuestionOption[], option_count?: number | null}} QuestionRecord
 *
 * @typedef {{categories?: string[] | Set<string> | null, modes?: string[] | null,
 *   options?: QuestionOption[]}} QuestionContext
 */

/**
 * Read a stored axis value the way the exports mean it: a number in 0-100, the
 * explicit `N/A` sentinel, or nothing.
 * @param {unknown} raw Stored value.
 * @returns {number | null} The numeric weight, or null for N/A / blank.
 */
function axisWeight(raw) {
  const text = String(raw ?? '').trim();
  if (text === '' || AXIS_NOT_APPLICABLE.test(text)) return null;
  if (!AXIS_NUMBER.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/**
 * How many of the 12 axes carry a deliberate value.
 *
 * Seed rows start at 0.0 on every axis, which means "not filled yet", so a zero
 * does not count. The `N/A` sentinel does: it is an answered axis.
 * @param {Record<string, unknown> | null | undefined} scoring Axis values.
 * @returns {number} Count in 0-12.
 */
export function filledAxisCount(scoring) {
  if (scoring === null || typeof scoring !== 'object') return 0;
  let count = 0;
  for (const axis of AXIS_KEYS) {
    const raw = String(scoring[axis] ?? '').trim();
    if (raw === '') continue;
    if (AXIS_NOT_APPLICABLE.test(raw) || axisWeight(raw) !== 0) count += 1;
  }
  return count;
}

/**
 * Whether a scoring vector has been filled in at all (any non-zero axis or an
 * explicit N/A).
 * @param {Record<string, unknown> | null | undefined} scoring Axis values.
 * @returns {boolean} True when at least one axis is scored.
 */
export function isScoringFilled(scoring) {
  return filledAxisCount(scoring) > 0;
}

/**
 * Whether every one of the 12 axes is the numeric 0 the seed writes.
 * @param {Record<string, unknown> | null | undefined} scoring Axis values.
 * @returns {boolean} True for the "scoring not filled yet" state.
 */
function allAxesZero(scoring) {
  if (scoring === null || typeof scoring !== 'object') return false;
  for (const axis of AXIS_KEYS) {
    if (axisWeight(scoring[axis]) !== 0) return false;
  }
  return true;
}

/**
 * Normalize a mode flag to 0 / 1 / null.
 * @param {unknown} value Raw flag.
 * @returns {0 | 1 | null} Normalized flag.
 */
function modeFlag(value) {
  if (value === true || value === 1) return 1;
  if (value === false || value === 0) return 0;
  const text = String(value ?? '').trim();
  if (text === '1') return 1;
  if (text === '0') return 0;
  return null;
}

/**
 * Validate one question and its answer options.
 *
 * Row convention: question-level findings use row 1; option *i* uses row
 * `i + 2` (the question is the header, the options follow). `column` is the
 * field name, so the form can put the message next to the input.
 *
 * An option with no `id` is new: the save handler inserts its zeroed
 * `answer_scoring` row in the same batch, so the pairing rule does not apply
 * to it yet, and it is reported as `scoring_not_filled` (a warning) instead.
 *
 * @param {QuestionRecord} record Question plus its options.
 * @param {QuestionContext} context Known category codes and mode flags.
 * @returns {{ok: boolean, errors: Array<object>, warnings: Array<object>}} Result.
 */
export function validateQuestion(record, context) {
  /** @type {Array<object>} */
  const errors = [];
  /** @type {Array<object>} */
  const warnings = [];

  const options = Array.isArray(record?.options)
    ? record.options
    : Array.isArray(context?.options)
      ? context.options
      : [];
  const modes =
    Array.isArray(context?.modes) && context.modes.length > 0 ? context.modes : MODE_FLAGS;
  const categories =
    context?.categories == null
      ? null
      : context.categories instanceof Set
        ? context.categories
        : new Set(context.categories);
  const categoryCodes = categories === null ? [] : [...categories];

  const fullText = String(record?.full_text ?? '').trim();
  if (fullText === '') {
    errors.push(fail(1, 'full_text', 'question_full_text_empty', 'question full text is empty'));
  }

  const categoryCode = String(record?.category_code ?? '').trim();
  if (categoryCode === '') {
    errors.push(
      fail(1, 'category_code', 'question_category_code_known', 'category code is empty'),
    );
  } else if (categories !== null && !categories.has(categoryCode)) {
    const hint = didYouMean(categoryCode, categoryCodes);
    errors.push(
      fail(
        1,
        'category_code',
        'question_category_code_known',
        `category code ${preview(categoryCode, 40)} is not one of the known categories.${hint}`,
      ),
    );
  }

  const priorityRaw = record?.priority_score;
  const priorityText = String(priorityRaw ?? '').trim();
  const priorityOk =
    typeof priorityRaw === 'number'
      ? Number.isFinite(priorityRaw)
      : priorityText !== '' && AXIS_NUMBER.test(priorityText);
  if (!priorityOk) {
    errors.push(
      fail(
        1,
        'priority_score',
        'question_priority_numeric',
        priorityText === ''
          ? 'priority score is empty'
          : `priority score ${preview(priorityText, 24)} is not a number`,
      ),
    );
  }

  for (const flag of modes) {
    if (modeFlag(record?.[flag]) === null) {
      const raw = String(record?.[flag] ?? '').trim();
      errors.push(
        fail(
          1,
          flag,
          'question_mode_flag',
          raw === ''
            ? `${flag} is missing; expected 0 or 1`
            : `${flag} is ${preview(raw, 24)}; expected 0 or 1`,
        ),
      );
    }
  }

  const hasOptionsArray = Array.isArray(record?.options) || Array.isArray(context?.options);
  const optionCount = hasOptionsArray
    ? options.length
    : Number.isFinite(Number(record?.option_count))
      ? Number(record?.option_count)
      : 0;
  if (optionCount < 2) {
    errors.push(
      fail(
        1,
        'options',
        'question_option_count',
        `question has ${optionCount} option(s); at least 2 are required`,
      ),
    );
  }

  /** @type {Map<string, number>} */
  const firstRowByText = new Map();
  options.forEach((option, index) => {
    const row = index + 2;
    const text = String(option?.answer_text ?? '').trim();
    const label = String(option?.theological_label ?? '').trim();
    const id = String(option?.id ?? '').trim();
    const scoring = option?.scoring ?? null;

    if (text === '') {
      errors.push(
        fail(row, 'answer_text', 'answer_text_empty', `option ${index + 1} answer text is empty`),
      );
    } else if (firstRowByText.has(text)) {
      errors.push(
        fail(
          row,
          'answer_text',
          'answer_text_unique',
          `answer text ${preview(text)} already appears on row ${firstRowByText.get(text)}`,
        ),
      );
    } else {
      firstRowByText.set(text, row);
    }

    if (label === '') {
      errors.push(
        fail(
          row,
          'theological_label',
          'answer_label_empty',
          `option ${index + 1} theological label is empty`,
        ),
      );
    }

    if (id !== '' && scoring === null) {
      const finding = answerScoringPairingError(id, false);
      errors.push(fail(row, 'answer_scoring', finding.rule, finding.message));
    } else if (scoring !== null) {
      for (const axis of AXIS_KEYS) {
        const finding = axisValueError(axis, scoring?.[axis]);
        if (finding !== null) errors.push(fail(row, axis, finding.rule, finding.message));
      }
    }

    if (id === '' || allAxesZero(scoring)) {
      warnings.push(
        fail(
          row,
          'answer_scoring',
          'scoring_not_filled',
          `option ${text === '' ? index + 1 : preview(text)} has all 12 axes at 0; scoring is not filled yet`,
        ),
      );
    }
  });

  return { ok: errors.length === 0, errors, warnings };
}
