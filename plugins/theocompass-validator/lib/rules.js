/**
 * The validation rules for the TheoCompass master exports.
 *
 * Every rule reports `{row, column, rule, message}` where `row` is the
 * 1-based physical line in the validated file (header is line 1) and `column`
 * is that file's header cell. Row 0 means the problem belongs to the file as a
 * whole (unknown dataset, missing reference, unreadable input).
 *
 * @module theocompass-validator/rules
 */

import {
  AXES,
  OPTIONAL_AXES,
  axisOf,
  denominationQuestionIds,
  normalize,
} from './schema.js';
import { Table, answerTextsByQuestion } from './table.js';
// Every rule below is defined once, in `shared/rules`, because the Cloudflare
// Worker and the admin form validate the same records. This file keeps only the
// table orchestration (which cell of which CSV) and re-exports the two helpers
// the plugin's public API had exposed since v0.1.
import {
  activeDescriptionError,
  answerTextError,
  axisValueError,
  fail,
  familyError,
  judgementErrors,
  questionError,
  splitMultiSelect,
  isActive,
} from '../../../shared/rules/index.js';

export { splitMultiSelect, isActive };

/** Human labels for the rule ids, used in summaries. */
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

/**
 * Report parser-level problems (syntax and row width) for a table.
 * @param {Table} table Table under validation.
 * @returns {Array<object>} Errors.
 */
function checkSyntax(table) {
  /** @type {Array<object>} */
  const errors = [];
  if (table.labels.length === 0) {
    return [
      fail(0, '', 'csv_syntax', 'the file has no header row; an RFC 4180 master export needs one'),
    ];
  }
  for (const finding of table.syntax) {
    const column = table.labels[finding.field] ?? `Column ${finding.field + 1}`;
    errors.push(fail(finding.line, column, 'csv_syntax', finding.message));
  }
  const width = table.columnCount;
  for (const record of table.records) {
    if (record.fields.length === width) continue;
    errors.push(
      fail(
        record.line,
        '',
        'csv_column_count',
        `row has ${record.fields.length} fields but the header has ${width}; unquoted delimiters or a missing field shift every following column`,
      ),
    );
  }
  return errors;
}

/**
 * Rule: every answer_options.id has exactly one answer_scoring row, and the
 * other way round.
 * @param {Table} table Table under validation.
 * @param {string} kind Detected kind.
 * @param {{options?: Table, scoring?: Table}} refs Tables taking part.
 * @returns {Array<object>} Errors.
 */
function checkAnswerPairing(table, kind) {
  /** @type {Array<object>} */
  const errors = [];
  /** @type {Map<string, {count: number, lines: number[], column: string, table: Table}>} */
  const seen = new Map();

  /** @param {Table} source @param {string} idColumn @param {string} role */
  const collect = (source, idColumn, role) => {
    const position = source.column(idColumn);
    if (position < 0) return;
    for (const record of source.records) {
      const id = Table.at(record, position).trim();
      const label = source.labels[position];
      if (id === '') {
        errors.push(
          fail(record.line, label, 'answer_option_scoring_pairing', `${role} id is empty`),
        );
        continue;
      }
      const key = `${role}:${id}`;
      const entry = seen.get(key);
      if (entry === undefined) {
        seen.set(key, { count: 1, lines: [record.line], column: label, table: source });
      } else {
        entry.count += 1;
        entry.lines.push(record.line);
        errors.push(
          fail(
            record.line,
            label,
            'answer_option_scoring_pairing',
            `${role} id ${JSON.stringify(id)} already appears on line ${entry.lines[0]}; exactly one row is required`,
          ),
        );
      }
    }
  };

  if (kind === 'answer_matrix' || kind === 'answer_options') {
    collect(table, 'Answer_ID', 'answer_options');
  }
  if (kind === 'answer_scoring') {
    collect(table, 'Answer_ID', 'answer_scoring');
  }

  const optionRows = [...seen.entries()].filter(([key]) => key.startsWith('answer_options:'));
  const scoreRows = [...seen.entries()].filter(([key]) => key.startsWith('answer_scoring:'));
  const scoreIds = new Set(scoreRows.map(([key]) => key.slice('answer_scoring:'.length)));
  const optionIds = new Set(optionRows.map(([key]) => key.slice('answer_options:'.length)));

  for (const [key, entry] of optionRows) {
    const id = key.slice('answer_options:'.length);
    if (scoreRows.length === 0) continue;
    if (scoreIds.has(id)) continue;
    errors.push(
      fail(
        entry.lines[0],
        entry.column,
        'answer_option_scoring_pairing',
        `answer_options id ${JSON.stringify(id)} has no answer_scoring row`,
      ),
    );
  }
  for (const [key, entry] of scoreRows) {
    const id = key.slice('answer_scoring:'.length);
    if (optionRows.length === 0) continue;
    if (optionIds.has(id)) continue;
    errors.push(
      fail(
        entry.lines[0],
        entry.column,
        'answer_option_scoring_pairing',
        `answer_scoring answer_id ${JSON.stringify(id)} has no answer_options row`,
      ),
    );
  }
  return errors;
}

/**
 * Rule: the question ids a denominations matrix asks must exist in questions.id.
 * @param {Table} table Denominations table.
 * @param {string[]} questionIds Matrix question ids.
 * @param {Set<string> | null} known Known question ids.
 * @returns {Array<object>} Errors.
 */
function checkDenominationQuestions(table, questionIds, known) {
  if (known === null) return [];
  /** @type {Array<object>} */
  const errors = [];
  for (const questionId of questionIds) {
    if (known.has(questionId)) continue;
    const label = table.labels.find((name) => normalize(name) === normalize(`${questionId}_Answer`));
    const finding = questionError(questionId);
    errors.push(fail(1, label ?? `${questionId}_Answer`, finding.rule, finding.message));
  }
  return errors;
}

/**
 * Rule: each selected answer text exists as an answer_options row for that
 * question.
 * @param {Table} table Denominations table.
 * @param {string[]} questionIds Matrix question ids.
 * @param {Map<string, string[]>} options Question id -> answer texts.
 * @returns {Array<object>} Errors.
 */
function checkSelectedAnswers(table, questionIds, options) {
  /** @type {Array<object>} */
  const errors = [];
  for (const questionId of questionIds) {
    const columnName = table.labels.find(
      (name) => normalize(name) === normalize(`${questionId}_Answer`),
    );
    if (columnName === undefined) continue;
    const position = table.column(columnName);
    const candidates = options.get(questionId) ?? [];
    for (const record of table.records) {
      const raw = Table.at(record, position).trim();
      if (raw === '') continue;
      const finding = answerTextError(questionId, raw, candidates);
      if (finding === null) continue;
      errors.push(fail(record.line, columnName, finding.rule, finding.message));
    }
  }
  return errors;
}

/**
 * Rule: certainty and tolerance cells use the allowed labels.
 *
 * A triplet left entirely blank means "not answered" and is skipped; a
 * certainty or tolerance left blank while its sibling triplet cell is set
 * means a missing judgement.
 *
 * @param {Table} table Denominations table.
 * @param {string[]} questionIds Matrix question ids.
 * @returns {Array<object>} Errors.
 */
function checkJudgements(table, questionIds) {
  /** @type {Array<object>} */
  const errors = [];
  for (const questionId of questionIds) {
    const certaintyName = table.labels.find(
      (name) => normalize(name) === normalize(`${questionId}_Certainty`),
    );
    const toleranceName = table.labels.find(
      (name) => normalize(name) === normalize(`${questionId}_Tolerance`),
    );
    if (certaintyName === undefined || toleranceName === undefined) continue;
    const certaintyPosition = table.column(certaintyName);
    const tolerancePosition = table.column(toleranceName);

    for (const record of table.records) {
      const certainty = Table.at(record, certaintyPosition).trim();
      const tolerance = Table.at(record, tolerancePosition).trim();
      for (const finding of judgementErrors(questionId, certainty, tolerance)) {
        const column = finding.suffix === 'Certainty' ? certaintyName : toleranceName;
        errors.push(fail(record.line, column, finding.rule, finding.message));
      }
    }
  }
  return errors;
}

/**
 * Rule: every family value exists in denomination_families.family_name.
 * @param {Table} table Denominations table.
 * @param {Set<string> | null} families Known family names.
 * @returns {Array<object>} Errors.
 */
function checkFamilies(table, families) {
  const position = table.column('Denomination_Family');
  if (position < 0) return [];
  const columnName = table.labels[position];
  /** @type {Array<object>} */
  const errors = [];

  for (const record of table.records) {
    const family = Table.at(record, position).trim();
    const finding = familyError(family, families);
    if (finding === null) continue;
    errors.push(fail(record.line, columnName, finding.rule, finding.message));
  }
  return errors;
}

/**
 * Rule: an active denomination row must carry a description.
 * @param {Table} table Denominations table.
 * @returns {Array<object>} Errors.
 */
function checkActiveDescriptions(table) {
  const activePosition = table.column('Is_Active');
  const descriptionPosition = table.column('Description');
  if (activePosition < 0 || descriptionPosition < 0) return [];
  /** @type {Array<object>} */
  const errors = [];
  for (const record of table.records) {
    const active = Table.at(record, activePosition);
    const description = Table.at(record, descriptionPosition).trim();
    const finding = activeDescriptionError(active, description);
    if (finding === null) continue;
    errors.push(
      fail(record.line, table.labels[descriptionPosition], finding.rule, finding.message),
    );
  }
  return errors;
}

/**
 * Rules: axis columns exist, hold numbers within 0-100, or an explicit
 * `N/A` marker meaning the axis is not applicable to that answer.
 * @param {Table} table Table carrying axis columns.
 * @returns {Array<object>} Errors.
 */
function checkAxes(table) {
  /** @type {Array<object>} */
  const errors = [];
  /** @type {Array<{canonical: string, position: number}>} */
  const present = [];
  for (const axis of AXES) {
    const position = table.labels.findIndex((label) => axisOf(label) === axis.canonical);
    if (position < 0) {
      errors.push(
        fail(
          1,
          axis.canonical,
          'axis_columns_missing',
          `expected axis column ${axis.canonical} is missing`,
        ),
      );
      continue;
    }
    present.push({ canonical: axis.canonical, position });
  }

  for (const { canonical, position } of present) {
    checkAxisValues(table, canonical, position, errors);
  }

  for (const axis of OPTIONAL_AXES) {
    const position = table.labels.findIndex((label) => axisOf(label) === axis.canonical);
    if (position < 0) continue;
    checkAxisValues(table, axis.canonical, position, errors);
  }

  return errors;
}

/**
 * Rule: one axis column holds numbers within 0-100 on every row.
 * @param {Table} table Table under validation.
 * @param {string} canonical Axis name.
 * @param {number} position Column position.
 * @param {Array<object>} errors Error sink.
 * @returns {void}
 */
function checkAxisValues(table, canonical, position, errors) {
  const label = table.labels[position];
  for (const record of table.records) {
    const finding = axisValueError(canonical, Table.at(record, position));
    if (finding === null) continue;
    errors.push(fail(record.line, label, finding.rule, finding.message));
  }
}

/**
 * Validate one parsed table.
 *
 * Cross-table rules are skipped when their reference file is absent; the
 * caller reports that absence separately so the result stays honest.
 *
 * @param {object} input
 * @param {Table} input.table Table under validation.
 * @param {import('./schema.js').DatasetKind} input.kind Detected kind.
 * @param {Map<string, Table>} input.references Sibling tables by kind.
 * @returns {{errors: Array<object>, applicable: string[], notes: string[]}} Findings.
 */
export function validateTable({ table, kind, references }) {
  const errors = [...checkSyntax(table)];
  const applicable = ['csv_syntax', 'csv_column_count'];
  /** @type {string[]} */
  const notes = [];

  const questions = references.get('questions') ?? null;
  const families = references.get('families') ?? null;
  const answerSource =
    references.get('answer_matrix') ?? references.get('answer_options') ?? null;

  if (kind === 'denominations') {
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

    const questionErrors = checkDenominationQuestions(table, questionIds, knownQuestions);
    const answerErrors = checkSelectedAnswers(table, questionIds, options);
    const judgementErrors = checkJudgements(table, questionIds);
    const familyErrors = checkFamilies(table, families === null ? null : familyNames(families));
    const descriptionErrors = checkActiveDescriptions(table);

    errors.push(...questionErrors, ...answerErrors, ...judgementErrors, ...familyErrors, ...descriptionErrors);
    applicable.push(
      'denomination_question_exists',
      'denomination_answer_text_matches_option',
      'certainty_allowed',
      'tolerance_allowed',
      'denomination_family_known',
      'active_description_empty',
    );
    notes.push(`${questionIds.length} question columns`);
    if (questions === null) notes.push('questions.id reference not found');
    if (answerSource === null) notes.push('answer_options reference not found');
    if (families === null) notes.push('denomination_families reference not found');
  }

  if (
    kind === 'answer_matrix' ||
    kind === 'answer_options' ||
    kind === 'answer_scoring'
  ) {
    if (kind === 'answer_options' || kind === 'answer_matrix') {
      errors.push(...checkAnswerPairing(table, kind));
      if (kind === 'answer_options') {
        const scoring = references.get('answer_scoring') ?? null;
        if (scoring !== null) {
          errors.push(...compareOptionAndScoringIds(table, scoring));
        }
        applicable.push('answer_option_scoring_pairing');
      } else {
        applicable.push('answer_option_scoring_pairing');
      }
    }
    if (kind === 'answer_scoring') {
      const options = references.get('answer_options') ?? null;
      if (options !== null) errors.push(...compareOptionAndScoringIds(options, table));
      applicable.push('answer_option_scoring_pairing');
    }
  }

  if (kind === 'answer_matrix' || kind === 'answer_scoring' || kind === 'hidden_dimensions') {
    const axisErrors = checkAxes(table);
    errors.push(...axisErrors);
    applicable.push('axis_numeric', 'axis_range', 'axis_columns_missing');
    const axisCount = table.labels.filter((label) => axisOf(label) !== undefined).length;
    notes.push(`${axisCount} axis columns`);
  }

  if (kind === 'questions' || kind === 'families') {
    notes.push('no cross-table rules apply to this file on its own');
  }

  if (kind === 'denominations') {
    const missingMeta = ['Denomination_ID', 'Denomination_Name'].filter((name) => !table.has(name));
    if (missingMeta.length > 0) {
      notes.push(`missing expected columns: ${missingMeta.join(', ')}`);
    }
  }

  return { errors, applicable, notes };
}

/**
 * Compare the id sets of separate answer_options and answer_scoring tables.
 * @param {Table} options answer_options table.
 * @param {Table} scoring answer_scoring table.
 * @returns {Array<object>} Errors.
 */
function compareOptionAndScoringIds(options, scoring) {
  /** @type {Array<object>} */
  const errors = [];
  const optionPosition = options.column('Answer_ID');
  const scoringPosition = scoring.column('Answer_ID');
  if (optionPosition < 0 || scoringPosition < 0) return errors;

  const optionIds = new Set(
    options.records.map((record) => Table.at(record, optionPosition).trim()),
  );
  const scoringIds = new Set(
    scoring.records.map((record) => Table.at(record, scoringPosition).trim()),
  );

  for (const record of options.records) {
    const id = Table.at(record, optionPosition).trim();
    if (id === '' || scoringIds.has(id)) continue;
    if (scoring.records.length === 0) continue;
    errors.push(
      fail(
        record.line,
        options.labels[optionPosition],
        'answer_option_scoring_pairing',
        `answer_options id ${JSON.stringify(id)} has no answer_scoring row`,
      ),
    );
  }
  for (const record of scoring.records) {
    const id = Table.at(record, scoringPosition).trim();
    if (id === '' || optionIds.has(id)) continue;
    if (options.records.length === 0) continue;
    errors.push(
      fail(
        record.line,
        scoring.labels[scoringPosition],
        'answer_option_scoring_pairing',
        `answer_scoring answer_id ${JSON.stringify(id)} has no answer_options row`,
      ),
    );
  }
  return errors;
}

/**
 * Family names from a denomination_families table.
 * @param {Table} table Families table.
 * @returns {Set<string>} Family names.
 */
function familyNames(table) {
  const position = table.column('Family_Name');
  if (position < 0) return new Set();
  return new Set(
    table.records
      .map((record) => Table.at(record, position).trim())
      .filter((name) => name !== ''),
  );
}
