/**
 * The validation pipeline: load the requested master file, find the sibling
 * exports cross-table rules need, run the rules, and shape the tool result.
 *
 * Kept free of Harness imports so it can be tested with plain Node.
 *
 * @module theocompass-validator/validate
 */

import { resolve } from 'node:path';
import { statSync } from 'node:fs';
import { detectKind } from './schema.js';
import { loadTable, resolveReferences } from './table.js';
import { validateTable } from './rules.js';
import { summarize } from './report.js';

/** Row reported for problems that belong to the file rather than one record. */
export const FILE_LEVEL_ROW = 0;

/** Hard cap on returned errors; the summary always reports the real total. */
export const MAX_ERRORS = 500;

/** Reference tables each dataset kind needs for its cross-table rules. */
const REQUIRED_REFERENCES = {
  denominations: [
    ['questions', 'questions.id'],
    ['answer_matrix', 'answer_options / answer_scoring (either export)'],
    ['families', 'denomination_families.family_name'],
  ],
  answer_options: [['answer_scoring', 'answer_scoring.answer_id']],
  answer_scoring: [['answer_options', 'answer_options.id']],
};

/** Readable reference names for skip messages. */
const KIND_LABELS = {
  denominations: 'denominations',
  answer_matrix: 'answer matrix',
  answer_options: 'answer options',
  answer_scoring: 'answer scoring',
  hidden_dimensions: 'hidden dimensions',
  questions: 'questions',
  families: 'families',
};

/**
 * Validate one file.
 *
 * @param {string} filePath Absolute path or a path relative to the working directory.
 * @param {{cwd?: string}} [options] Base directory for relative paths.
 * @returns {Promise<{ok: boolean, errors: Array<{row: number, column: string, rule: string, message: string}>, summary: string}>} Tool result.
 */
export async function validateFile(filePath, options = {}) {
  const requested = String(filePath ?? '').trim();
  if (requested === '') {
    return fileFailure(
      '',
      'filePath is required and must point at a TheoCompass master CSV/TSV',
      'empty_file_path',
    );
  }

  const base = typeof options.cwd === 'string' && options.cwd !== '' ? options.cwd : process.cwd();
  const absolute = resolve(base, requested);
  let stats;
  try {
    stats = statSync(absolute);
  } catch (error) {
    return fileFailure(
      absolute,
      `cannot read ${absolute}: ${error instanceof Error ? error.message : String(error)}`,
      'file_unreadable',
    );
  }
  if (!stats.isFile()) {
    return fileFailure(absolute, `${absolute} is not a file`, 'file_unreadable');
  }

  let table;
  try {
    table = loadTable(absolute);
  } catch (error) {
    return fileFailure(
      absolute,
      `cannot parse ${absolute}: ${error instanceof Error ? error.message : String(error)}`,
      'file_unreadable',
    );
  }

  if (table.columnCount === 0) {
    return fileFailure(absolute, `${absolute} has no header row`, 'csv_syntax');
  }

  const kind = detectKind(table.labels);
  if (kind === 'unknown') {
    const header = table.labels.slice(0, 10).map((label) => JSON.stringify(label)).join(', ');
    return {
      ok: false,
      errors: [
        {
          row: FILE_LEVEL_ROW,
          column: '',
          rule: 'unrecognized_dataset',
          message: `header does not match a TheoCompass master table (first columns: ${header}). Expected Question_ID, Answer_ID, Denomination_ID, Category + Question_ID, or Family_ID + Family_Name.`,
        },
      ],
      summary: `${absolute}: unrecognized table — no rule could be applied.`,
    };
  }

  /** @type {Map<string, object>} */
  const references = new Map();
  /** @type {Array<{row: number, column: string, rule: string, message: string}>} */
  const errors = [];

  const resolved = resolveReferences(absolute, kind);
  const wanted = REQUIRED_REFERENCES[kind] ?? [];
  for (const [referenceKind, label] of wanted) {
    const candidates = referenceKind === 'answer_matrix'
      ? ['answer_matrix', 'answer_options']
      : [referenceKind];
    const foundKind = candidates.find((candidate) => resolved.found.has(candidate));
    if (foundKind === undefined) {
      errors.push({
        row: FILE_LEVEL_ROW,
        column: '',
        rule: 'reference_file_missing',
        message: `cannot check ${label}: no ${KIND_LABELS[referenceKind] ?? referenceKind} export found in ${resolved.scanned.join(
          ' or ',
        )}`,
      });
      continue;
    }
    try {
      const referenceTable = loadTable(resolved.found.get(foundKind));
      if (referenceTable.columnCount === 0) throw new Error('no header row');
      references.set(referenceKind, referenceTable);
    } catch (error) {
      errors.push({
        row: FILE_LEVEL_ROW,
        column: '',
        rule: 'reference_file_missing',
        message: `cannot read ${resolved.found.get(foundKind)}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    }
  }

  const result = validateTable({ table, kind, references });
  errors.push(...result.errors);

  const sorted = stableSort(errors);
  const truncated = sorted.length > MAX_ERRORS;
  const returned = truncated ? sorted.slice(0, MAX_ERRORS) : sorted;
  const summary = summarize({
    table,
    kind,
    errors: sorted,
    references,
    notes: result.notes,
    truncated,
    returned: returned.length,
  });

  return {
    ok: sorted.length === 0,
    errors: returned,
    summary,
  };
}

/**
 * Order errors by line, then column, keeping rule order within a cell.
 * @param {Array<{row: number, column: string}>} errors Errors.
 * @returns {Array<object>} Sorted copy.
 */
function stableSort(errors) {
  return errors
    .map((error, order) => ({ error, order }))
    .sort((left, right) => {
      if (left.error.row !== right.error.row) return left.error.row - right.error.row;
      if (left.error.column !== right.error.column) {
        return left.error.column < right.error.column ? -1 : 1;
      }
      return left.order - right.order;
    })
    .map((entry) => entry.error);
}

/**
 * Build a file-level failure result.
 * @param {string} path Absolute path (may be empty).
 * @param {string} message Explanation.
 * @param {string} rule Rule id.
 * @returns {{ok: boolean, errors: Array<object>, summary: string}} Result.
 */
function fileFailure(path, message, rule) {
  return {
    ok: false,
    errors: [{ row: FILE_LEVEL_ROW, column: '', rule, message }],
    summary: `${path === '' ? 'no file' : path}: ${message}`,
  };
}
