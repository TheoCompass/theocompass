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
  CERTAINTY_VALUES,
  OPTIONAL_AXES,
  TOLERANCE_VALUES,
  axisOf,
  denominationQuestionIds,
  normalize,
} from './schema.js';
import { Table, answerTextsByQuestion } from './table.js';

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

/** Longest answer cell the multi-select splitter will examine. */
const MAX_SPLIT_INPUT = 2000;

/** Separators the exports have used between multi-select answers. */
const SPLIT_SEPARATORS = ['', ', ', '; '];

/**
 * Create an error record.
 * @param {number} row Row line (0 = file level).
 * @param {string} column Column header name ('' = not column specific).
 * @param {string} rule Rule id.
 * @param {string} message Human explanation.
 * @returns {{row: number, column: string, rule: string, message: string}} Error.
 */
function fail(row, column, rule, message) {
  return { row, column, rule, message };
}

/**
 * Quote a value for a message, truncating long cells.
 * @param {string} value Raw value.
 * @param {number} [limit] Max characters.
 * @returns {string} Quoted preview.
 */
function preview(value, limit = 80) {
  const text = value.replace(/\s+/g, ' ').trim();
  return JSON.stringify(text.length > limit ? `${text.slice(0, limit)}...` : text);
}

/**
 * Case-insensitive hint for a value close to an allowed label.
 * @param {string} value Unknown value.
 * @param {string[]} allowed Allowed labels.
 * @returns {string} Hint fragment (empty when nothing is close).
 */
function didYouMean(value, allowed) {
  const lower = value.toLowerCase();
  /** @type {{label: string, score: number} | null} */
  let best = null;
  for (const label of allowed) {
    const target = label.toLowerCase();
    const score =
      target === lower
        ? 0
        : lower.length >= 4 && (target.startsWith(lower) || lower.startsWith(target))
          ? 1
          : editDistance(lower, target) <= 2
            ? 2
            : Infinity;
    if (score < (best?.score ?? Infinity)) best = { label, score };
  }
  return best === null ? '' : ` Did you mean ${JSON.stringify(best.label)}?`;
}

/**
 * Levenshtein distance for short label comparisons.
 * @param {string} left First string.
 * @param {string} right Second string.
 * @returns {number} Edit distance.
 */
function editDistance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length];
}

/**
 * Split a multi-select answer cell into known answer texts.
 *
 * The exports join several selected options in one cell with `", "` (and the
 * legacy SQL seed used `|`, which never appears in the current files). Answer
 * texts themselves contain commas, so the split re-uses the option list and
 * requires every segment to be an exact option text.
 *
 * @param {string} text Cell text.
 * @param {string[]} options Option texts for that question.
 * @returns {string[] | null} Segments, or `null` when the cell is not a
 *   concatenation of known options.
 */
export function splitMultiSelect(text, options) {
  if (text.length > MAX_SPLIT_INPUT || options.length === 0) return null;
  const ordered = [...options].sort((left, right) => right.length - left.length);
  /** @type {Map<number, string[] | null>} */
  const memo = new Map();

  /**
   * @param {number} position Offset in the cell.
   * @returns {string[] | null} Remaining segments.
   */
  const walk = (position) => {
    if (position === text.length) return [];
    if (memo.has(position)) return memo.get(position);
    memo.set(position, null);
    for (const option of ordered) {
      if (!text.startsWith(option, position)) continue;
      const end = position + option.length;
      for (const separator of SPLIT_SEPARATORS) {
        if (separator !== '' && !text.startsWith(separator, end)) continue;
        const rest = walk(end + separator.length);
        if (rest !== null) {
          const result = [option, ...rest];
          memo.set(position, result);
          return result;
        }
      }
    }
    return null;
  };

  const segments = walk(0);
  return segments !== null && segments.length > 1 ? segments : null;
}

/**
 * Whether an is_active cell means the row is active.
 * @param {string} value Raw cell.
 * @returns {boolean} Active flag.
 */
export function isActive(value) {
  const flag = value.trim().toLowerCase();
  return flag === 'true' || flag === '1' || flag === 'yes' || flag === 'y' || flag === 't';
}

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
    errors.push(
      fail(
        1,
        label ?? `${questionId}_Answer`,
        'denomination_question_exists',
        `question ${JSON.stringify(questionId)} does not exist in questions.id`,
      ),
    );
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
      if (candidates.includes(raw)) continue;
      if (splitMultiSelect(raw, candidates) !== null) continue;
      const detail =
        candidates.length === 0
          ? `no answer_options rows exist for question ${JSON.stringify(questionId)}`
          : `${JSON.stringify(questionId)} has ${candidates.length} answer options and none of them (nor a ", "-joined combination) matches`;
      errors.push(
        fail(
          record.line,
          columnName,
          'denomination_answer_text_matches_option',
          `answer ${preview(raw)} was not found: ${detail}`,
        ),
      );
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
      if (certainty === '' && tolerance === '') continue;

      if (certainty === '') {
        errors.push(
          fail(
            record.line,
            certaintyName,
            'certainty_allowed',
            `certainty is empty while ${questionId} has a tolerance; use one of ${CERTAINTY_VALUES.join(', ')}`,
          ),
        );
      } else if (!CERTAINTY_VALUES.includes(certainty)) {
        errors.push(
          fail(
            record.line,
            certaintyName,
            'certainty_allowed',
            `unknown certainty ${JSON.stringify(certainty)}; allowed: ${CERTAINTY_VALUES.join(', ')}.${didYouMean(certainty, CERTAINTY_VALUES)}`,
          ),
        );
      }

      if (tolerance === '') {
        errors.push(
          fail(
            record.line,
            toleranceName,
            'tolerance_allowed',
            `tolerance is empty while ${questionId} has a certainty; use one of ${TOLERANCE_VALUES.join(', ')}`,
          ),
        );
      } else if (!TOLERANCE_VALUES.includes(tolerance)) {
        errors.push(
          fail(
            record.line,
            toleranceName,
            'tolerance_allowed',
            `unknown tolerance ${JSON.stringify(tolerance)}; allowed: ${TOLERANCE_VALUES.join(', ')}.${didYouMean(tolerance, TOLERANCE_VALUES)}`,
          ),
        );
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
  const lowered = families === null ? null : new Set([...families].map((name) => name.toLowerCase()));

  for (const record of table.records) {
    const family = Table.at(record, position).trim();
    if (family === '') {
      errors.push(
        fail(record.line, columnName, 'denomination_family_known', 'family is empty'),
      );
      continue;
    }
    if (families === null) continue;
    if (families.has(family)) continue;
    const caseOnly =
      lowered !== null && lowered.has(family.toLowerCase())
        ? ` It matches a known family apart from letter case.`
        : '';
    errors.push(
      fail(
        record.line,
        columnName,
        'denomination_family_known',
        `family ${JSON.stringify(family)} is not a denomination_families.family_name.${caseOnly}`,
      ),
    );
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
    if (!isActive(Table.at(record, activePosition))) continue;
    if (Table.at(record, descriptionPosition).trim() !== '') continue;
    errors.push(
      fail(
        record.line,
        table.labels[descriptionPosition],
        'active_description_empty',
        'row is active (is_active = 1) but Description is empty',
      ),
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
const AXIS_NOT_APPLICABLE = /^n\/a$/i;

function checkAxisValues(table, canonical, position, errors) {
  const label = table.labels[position];
  for (const record of table.records) {
    const raw = Table.at(record, position).trim();
    if (raw === '') {
      errors.push(fail(record.line, label, 'axis_numeric', `${canonical} is empty`));
      continue;
    }
    // `N/A` is the master data's explicit "axis not applicable" sentinel; the
    // seed builder omits the column (null) rather than writing a zero score.
    if (AXIS_NOT_APPLICABLE.test(raw)) continue;
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) {
      errors.push(
        fail(record.line, label, 'axis_numeric', `${canonical} is not a number: ${preview(raw, 24)}`),
      );
      continue;
    }
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      errors.push(
        fail(
          record.line,
          label,
          'axis_range',
          `${canonical} is ${JSON.stringify(raw)}, outside the 0-100 range`,
        ),
      );
    }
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
