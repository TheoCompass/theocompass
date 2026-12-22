/**
 * The shared TheoCompass rules.
 *
 * One definition of every rule, imported by:
 *
 *   - `plugins/theocompass-validator` for the master CSV/TSV exports;
 *   - `theocompass-api` for the admin save handler;
 *   - `frontend/app/admin` for the client-side validation panel.
 *
 * Because the form and the Worker import this same module, the two validation
 * results cannot disagree.
 *
 * Standard library only: no runtime dependencies, so the file can run in Node
 * (the DSH plugin), workerd (the Worker) and the browser (the form).
 *
 * @module @theocompass/rules
 */

import { answerTextError } from './answers.js';
import { axisValueError } from './axes.js';
import { familyError } from './families.js';
import { CERTAINTY_LABELS, TOLERANCE_LABELS, isActive, judgementErrors } from './labels.js';
import { silenceKind } from './authoring.js';
import { fail } from './text.js';

export {
  splitMultiSelect,
  matchesAnswerText,
  answerTextError,
  selectedOptionIds,
  selectedOptionText,
} from './answers.js';
export { answerScoringPairingError, answerOptionsPairingError } from './pairing.js';
export {
  MODE_FLAGS,
  filledAxisCount,
  isScoringFilled,
  validateQuestion,
} from './questions.js';
export { AXIS_NOT_APPLICABLE, AXIS_NUMBER, axisValueError } from './axes.js';
export { familyError } from './families.js';
export {
  ALLOWED_LABELS,
  AXIS_KEYS,
  CERTAINTY_LABELS,
  TOLERANCE_LABELS,
  isActive,
  judgementErrors,
} from './labels.js';
export {
  AXIS_DISPLAY_NAMES,
  AXIS_NA_SENTINEL,
  AXIS_OPTIONS,
  AXIS_ROWS,
  SCORING_MODES,
  isAxisNA,
  scoringVector,
  validateScoring,
} from './scoring.js';
export {
  SOURCE_TABLES,
  SOURCE_STRENGTHS,
  SOURCE_STRENGTH_LABELS,
  CERTAINTY_ORDER,
  isSourceStrength,
  sourceStrengthOf,
  certaintyCapFor,
  isCitableSource,
  isHttpUrl,
  isIsoDate,
  validateSourceRef,
} from './provenance.js';
export { fail, preview, didYouMean, editDistance } from './text.js';
export {
  AUTHORING_LIMITS,
  TECHNICAL_TERMS,
  answerCertaintyCapFindings,
  checkAuthoringItems,
  checkDenominationItems,
  checkDenominationItemFindings,
  checkDenominationState,
  checkHiddenItems,
  checkHiddenState,
  checkQuestionContentState,
  countWords,
  foundedYearError,
  stateFromQuestionContentItems,
  technicalTermHits,
} from './authoring.js';

/**
 * The rule that a question id exists in `questions.id`.
 * @param {string} questionId Question id.
 * @returns {{rule: string, message: string}} Finding.
 */
export function questionError(questionId) {
  return {
    rule: 'denomination_question_exists',
    message: `question ${JSON.stringify(questionId)} does not exist in questions.id`,
  };
}

/**
 * The rule that an active denomination row carries a description.
 * @param {unknown} activeValue Raw `is_active` value.
 * @param {string} description Description text.
 * @returns {{rule: string, message: string} | null} Finding, or null.
 */
export function activeDescriptionError(activeValue, description) {
  if (!isActive(activeValue)) return null;
  if (String(description ?? '').trim() !== '') return null;
  return {
    rule: 'active_description_empty',
    message: 'row is active (is_active = 1) but Description is empty',
  };
}

/**
 * @typedef {{question_id: string, answer_text?: string | null,
 *   certainty?: string | null, tolerance?: string | null}} DenominationAnswer
 *
 * @typedef {{id: string, name?: string | null, family?: string | null,
 *   is_active?: unknown, description?: string | null,
 *   answers?: DenominationAnswer[]}} DenominationRecord
 *
 * @typedef {{id: string}} QuestionRef
 *
 * @typedef {{
 *   questions: QuestionRef[] | null,
 *   optionsByQuestion: Map<string, string[]> | Record<string, string[]>,
 *   families: Set<string> | string[] | null,
 * }} ValidationContext
 */

/**
 * Validate one denomination and its answers.
 *
 * Columns are the master export's header cells (`GOD_01_Answer`, `Family`,
 * `Description`, ...) so the same error can be rendered by the CSV validator's
 * UI and by the admin form. `row` is the 1-based position in the submitted
 * answer list; denomination-level findings use row 1.
 *
 * A question with no answer is not an error here: the master data is partial by
 * design, and the admin surfaces report "missing" as a count rather than as a
 * failing rule.
 *
 * @param {DenominationRecord} record Denomination plus its answer rows.
 * @param {ValidationContext} context Question list, their options, and families.
 * @returns {{ok: boolean, errors: Array<{row: number, column: string, rule: string, message: string}>}}
 *   Validation result.
 */
export function validateDenomination(record, context) {
  const errors = [];
  const answers = Array.isArray(record?.answers) ? record.answers : [];
  const knownQuestions =
    context?.questions == null
      ? null
      : new Set(
          context.questions
            .map((question) => String(question?.id ?? '').trim())
            .filter((id) => id !== ''),
        );
  const optionsFor = (questionId) => {
    const source = context?.optionsByQuestion;
    if (source instanceof Map) return source.get(questionId) ?? [];
    if (source !== null && typeof source === 'object') return source[questionId] ?? [];
    return [];
  };
  const familyNames =
    context?.families == null
      ? null
      : context.families instanceof Set
        ? context.families
        : new Set(context.families);

  answers.forEach((answer, index) => {
    const row = index + 1;
    const questionId = String(answer?.question_id ?? '').trim();
    const answerText = String(answer?.answer_text ?? '').trim();
    const certainty = String(answer?.certainty ?? '').trim();
    const tolerance = String(answer?.tolerance ?? '').trim();

    if (questionId === '') {
      errors.push(fail(row, 'Question_ID', 'denomination_question_exists', 'question id is empty'));
      return;
    }

    if (knownQuestions !== null && !knownQuestions.has(questionId)) {
      const finding = questionError(questionId);
      errors.push(fail(row, `${questionId}_Answer`, finding.rule, finding.message));
    }

    if (answerText !== '') {
      const finding = answerTextError(questionId, answerText, optionsFor(questionId));
      if (finding !== null) {
        errors.push(fail(row, `${questionId}_Answer`, finding.rule, finding.message));
      }
    }

    for (const finding of judgementErrors(questionId, certainty, tolerance)) {
      errors.push(
        fail(row, `${questionId}_${finding.suffix}`, finding.rule, finding.message),
      );
    }

    // A blank answer with filled labels is a silence, and only the two
    // canonical silence pairs are valid (docs/DATA_AUTHORING_RULES.md §3.2).
    // A partial/unknown label is already reported by judgementErrors above.
    if (
      answerText === '' &&
      certainty !== '' &&
      tolerance !== '' &&
      CERTAINTY_LABELS.includes(certainty) &&
      TOLERANCE_LABELS.includes(tolerance) &&
      silenceKind(certainty, tolerance) === null
    ) {
      errors.push(
        fail(
          row,
          `${questionId}_Certainty`,
          'denomination_silence_pair',
          `question ${questionId} has no answer, so its labels must be one of the two silence pairs: Not Sure + Discerning (apathetic) or Certain + Opposed (hostile); got ${certainty} + ${tolerance}.`,
        ),
      );
    }
  });

  const familyFinding = familyError(record?.family, familyNames);
  if (familyFinding !== null) {
    errors.push(fail(1, 'Family', familyFinding.rule, familyFinding.message));
  }

  const descriptionFinding = activeDescriptionError(record?.is_active, record?.description);
  if (descriptionFinding !== null) {
    errors.push(fail(1, 'Description', descriptionFinding.rule, descriptionFinding.message));
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Validate one axis cell (re-exported for callers that only need the check).
 * @param {string} canonical Axis key.
 * @param {string} raw Raw value.
 * @returns {{rule: string, message: string} | null} Finding, or null.
 */
export function validateAxisValue(canonical, raw) {
  return axisValueError(canonical, raw);
}
