/**
 * Human-facing summary and chat rendering for a validation run.
 * @module theocompass-validator/report
 */

import { basename } from 'node:path';

/** Readable dataset names. */
const KIND_LABELS = {
  denominations: 'denominations + doctrine matrix',
  answer_matrix: 'answer options + scoring matrix',
  answer_options: 'answer options',
  answer_scoring: 'answer scoring',
  hidden_dimensions: 'hidden dimensions',
  questions: 'questions',
  families: 'denomination families',
  unknown: 'unrecognized file',
};

/**
 * @param {string} kind Detected kind.
 * @returns {string} Display label.
 */
export function kindLabel(kind) {
  return KIND_LABELS[kind] ?? kind;
}

/**
 * Count errors per rule, preserving first-seen order.
 * @param {Array<{rule: string}>} errors Errors.
 * @returns {Array<[string, number]>} Rule counts.
 */
export function countByRule(errors) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const error of errors) counts.set(error.rule, (counts.get(error.rule) ?? 0) + 1);
  return [...counts.entries()];
}

/**
 * Build the one-line (well, one-paragraph) summary returned by the tool.
 *
 * @param {object} input
 * @param {{path: string, rowCount: number, columnCount: number, delimiterName: string}} input.table Table facts.
 * @param {string} input.kind Detected kind.
 * @param {Array<{rule: string}>} input.errors All errors (before truncation).
 * @param {Map<string, {name: string, rowCount: number}>} input.references Loaded reference tables.
 * @param {string[]} input.notes Extra context fragments.
 * @param {boolean} input.truncated Whether the error list was capped.
 * @param {number} input.returned Number of errors returned.
 * @returns {string} Summary text.
 */
export function summarize({ table, kind, errors, references, notes, truncated, returned }) {
  const parts = [];
  parts.push(
    `${basename(table.path)}: ${kindLabel(kind)} — ${table.rowCount} data rows, ${table.columnCount} columns, ${table.delimiterName}-separated.`,
  );

  if (errors.length === 0) {
    parts.push('All applicable checks passed.');
  } else {
    const counts = countByRule(errors)
      .sort((left, right) => right[1] - left[1])
      .map(([rule, count]) => `${rule} ${count}`)
      .join(', ');
    parts.push(`${errors.length} error${errors.length === 1 ? '' : 's'} — ${counts}.`);
    if (truncated) parts.push(`Showing the first ${returned}.`);
  }

  if (references.size > 0) {
    const used = [...references.values()]
      .map((reference) => `${reference.name} (${reference.rowCount} rows)`)
      .join(', ');
    parts.push(`References: ${used}.`);
  }

  const tail = notes.filter((note) => note !== '');
  if (tail.length > 0) parts.push(`Notes: ${tail.join('; ')}.`);
  return parts.join(' ');
}

/**
 * Render the tool result for the conversation.
 *
 * @param {object} value Tool result.
 * @param {number} [limit] Error lines to show.
 * @returns {string} Text block.
 */
export function renderReport(value, limit = 12) {
  const lines = [`${value.ok ? 'PASS' : 'FAIL'} — ${value.summary}`];
  if (value.errors.length > 0) {
    for (const error of value.errors.slice(0, limit)) {
      const where = error.row > 0 ? `line ${error.row}` : 'file';
      const column = error.column === '' ? '' : `, ${JSON.stringify(error.column)}`;
      lines.push(`${where}${column} [${error.rule}]: ${error.message}`);
    }
    if (value.errors.length > limit) {
      lines.push(`... ${value.errors.length - limit} more error(s) not shown.`);
    }
  }
  return lines.join('\n');
}
