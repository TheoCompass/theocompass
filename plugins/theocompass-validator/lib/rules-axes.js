import { AXES, OPTIONAL_AXES, axisOf } from './schema.js';
import { Table } from './table.js';
import { collectFindings } from './rules-findings.js';
import { axisValueError, fail } from '../../../shared/rules/index.js';
function checkAxisValues(table, canonical, position, errors) {
  collectFindings(errors, table, position, (record) =>
    axisValueError(canonical, Table.at(record, position)),
  );
}
export function checkAxes(table) {
  const errors = [];
  const present = [];
  for (const axis of AXES) {
    const position = table.labels.findIndex((label) => axisOf(label) === axis.canonical);
    if (position < 0) {
      errors.push(
        fail(1, axis.canonical, 'axis_columns_missing', `expected axis column ${axis.canonical} is missing`),
      );
      continue;
    }
    present.push({ canonical: axis.canonical, position });
  }
  for (const { canonical, position } of present) checkAxisValues(table, canonical, position, errors);
  for (const axis of OPTIONAL_AXES) {
    const position = table.labels.findIndex((label) => axisOf(label) === axis.canonical);
    if (position < 0) continue;
    checkAxisValues(table, axis.canonical, position, errors);
  }
  return errors;
}
