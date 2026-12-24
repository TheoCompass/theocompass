import { normalize } from './schema.js';
import { fail } from '../../../shared/rules/index.js';
export function collectFindings(errors, table, position, findingFor) {
  const label = table.labels[position];
  for (const record of table.records) {
    const finding = findingFor(record);
    if (finding !== null) errors.push(fail(record.line, label, finding.rule, finding.message));
  }
}
export function namedColumn(table, expected) {
  const target = normalize(expected);
  return table.labels.find((name) => normalize(name) === target);
}
