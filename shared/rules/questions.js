import { AXIS_NOT_APPLICABLE, AXIS_NUMBER, axisValueError } from './axes.js';
import { AXIS_KEYS } from './labels.js';
import { answerScoringPairingError } from './pairing.js';
import { isAxisNA } from './scoring.js';
import { didYouMean, fail, preview } from './text.js';
export const MODE_FLAGS = ['include_quick', 'include_standard', 'include_deep'];
function axisWeight(raw) {
  const text = String(raw ?? '').trim();
  if (text === '' || AXIS_NOT_APPLICABLE.test(text)) return null;
  if (!AXIS_NUMBER.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}
export function filledAxisCount(scoring) {
  if (scoring === null || typeof scoring !== 'object') return 0;
  let count = 0;
  for (const axis of AXIS_KEYS) {
    if (isAxisNA(scoring[axis])) {
      count += 1;
      continue;
    }
    const raw = String(scoring[axis] ?? '').trim();
    if (raw === '') continue;
    if (AXIS_NOT_APPLICABLE.test(raw) || axisWeight(raw) !== null) count += 1;
  }
  return count;
}
export function isScoringFilled(scoring) {
  return filledAxisCount(scoring) === AXIS_KEYS.length;
}
function modeFlag(value) {
  if (value === true || value === 1) return 1;
  if (value === false || value === 0) return 0;
  const text = String(value ?? '').trim();
  if (text === '1') return 1;
  if (text === '0') return 0;
  return null;
}
export function validateQuestion(record, context) {
  const errors = [];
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
        if (isAxisNA(scoring?.[axis])) continue;
        const finding = axisValueError(axis, scoring?.[axis]);
        if (finding !== null) errors.push(fail(row, axis, finding.rule, finding.message));
      }
    }
  });
  return { ok: errors.length === 0, errors, warnings };
}
