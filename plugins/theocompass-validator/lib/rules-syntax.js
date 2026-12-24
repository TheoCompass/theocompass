import { fail } from '../../../shared/rules/index.js';
export function checkSyntax(table) {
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
