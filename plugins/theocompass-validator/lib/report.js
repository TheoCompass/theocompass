import { basename } from 'node:path';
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
export function kindLabel(kind) {
  return KIND_LABELS[kind] ?? kind;
}
export function countByRule(errors) {
  const counts = new Map();
  for (const error of errors) counts.set(error.rule, (counts.get(error.rule) ?? 0) + 1);
  return [...counts.entries()];
}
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
