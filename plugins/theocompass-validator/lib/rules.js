import { axisOf, denominationQuestionIds } from './schema.js';
import { Table, answerTextsByQuestion } from './table.js';
import { splitMultiSelect, isActive } from '../../../shared/rules/index.js';
import { checkSyntax } from './rules-syntax.js';
import { checkAnswerPairing, compareOptionAndScoringIds } from './rules-pairing.js';
import {
  checkActiveDescriptions,
  checkDenominationQuestions,
  checkFamilies,
  checkJudgements,
  checkSelectedAnswers,
  familyNames,
} from './rules-denominations.js';
import { checkAxes } from './rules-axes.js';
export { splitMultiSelect, isActive };
export const RULE_LABELS = {
  csv_syntax: 'RFC 4180 syntax',
  csv_column_count: 'row width matches header',
  unrecognized_dataset: 'dataset recognized',
  reference_file_missing: 'reference file present',
  answer_option_scoring_pairing: 'answer_options.id <-> answer_scoring.answer_id (1:1)',
  denomination_question_exists: 'denomination question ids exist in questions.id',
  denomination_answer_text_matches_option: 'selected answers exist in answer_options',
  certainty_allowed: 'certainty labels',
  tolerance_allowed: 'tolerance labels',
  denomination_family_known: 'denomination family exists in denomination_families',
  active_description_empty: 'active rows have a description',
  axis_columns_missing: 'axis columns present',
  axis_numeric: 'axis values numeric',
  axis_range: 'axis values within 0-100',
};
function validateDenominations(table, { questions, families, answerSource, errors }) {
  const questionIds = denominationQuestionIds(table.labels);
  const knownQuestions =
    questions === null
      ? null
      : new Set(
          questions.records
            .map((record) => questions.text(record, 'Question_ID'))
            .filter((id) => id !== ''),
        );
  const options = answerSource === null ? new Map() : answerTextsByQuestion(answerSource);
  errors.push(
    ...checkDenominationQuestions(table, questionIds, knownQuestions),
    ...checkSelectedAnswers(table, questionIds, options),
    ...checkJudgements(table, questionIds),
    ...checkFamilies(table, families === null ? null : familyNames(families)),
    ...checkActiveDescriptions(table),
  );
  const notes = [`${questionIds.length} question columns`];
  if (questions === null) notes.push('questions.id reference not found');
  if (answerSource === null) notes.push('answer_options reference not found');
  if (families === null) notes.push('denomination_families reference not found');
  const missingMeta = ['Denomination_ID', 'Denomination_Name'].filter((name) => !table.has(name));
  if (missingMeta.length > 0) notes.push(`missing expected columns: ${missingMeta.join(', ')}`);
  return {
    errors,
    applicable: [
      'denomination_question_exists',
      'denomination_answer_text_matches_option',
      'certainty_allowed',
      'tolerance_allowed',
      'denomination_family_known',
      'active_description_empty',
    ],
    notes,
  };
}
export function validateTable({ table, kind, references }) {
  const errors = [...checkSyntax(table)];
  const applicable = ['csv_syntax', 'csv_column_count'];
  const questions = references.get('questions') ?? null;
  const families = references.get('families') ?? null;
  const answerSource =
    references.get('answer_matrix') ?? references.get('answer_options') ?? null;
  if (kind === 'denominations') {
    const result = validateDenominations(table, { questions, families, answerSource, errors });
    applicable.push(...result.applicable);
    return { errors: result.errors, applicable, notes: result.notes };
  }
  const notes = [];
  if (kind === 'answer_options' || kind === 'answer_matrix') {
    errors.push(...checkAnswerPairing(table, kind));
    if (kind === 'answer_options') {
      const scoring = references.get('answer_scoring') ?? null;
      if (scoring !== null) errors.push(...compareOptionAndScoringIds(table, scoring));
    }
    applicable.push('answer_option_scoring_pairing');
  } else if (kind === 'answer_scoring') {
    errors.push(...checkAnswerPairing(table, kind));
    const options = references.get('answer_options') ?? null;
    if (options !== null) errors.push(...compareOptionAndScoringIds(options, table));
    applicable.push('answer_option_scoring_pairing');
  }
  if (kind === 'answer_matrix' || kind === 'answer_scoring' || kind === 'hidden_dimensions') {
    errors.push(...checkAxes(table));
    applicable.push('axis_numeric', 'axis_range', 'axis_columns_missing');
    const axisCount = table.labels.filter((label) => axisOf(label) !== undefined).length;
    notes.push(`${axisCount} axis columns`);
  }
  if (kind === 'questions' || kind === 'families') {
    notes.push('no cross-table rules apply to this file on its own');
  }
  return { errors, applicable, notes };
}
