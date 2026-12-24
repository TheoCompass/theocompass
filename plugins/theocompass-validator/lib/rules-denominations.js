import { Table } from './table.js';
import { collectFindings, namedColumn } from './rules-findings.js';
import {
  activeDescriptionError,
  answerTextError,
  fail,
  familyError,
  judgementErrors,
  questionError,
} from '../../../shared/rules/index.js';
export function checkDenominationQuestions(table, questionIds, known) {
  if (known === null) return [];
  const errors = [];
  for (const questionId of questionIds) {
    if (known.has(questionId)) continue;
    const label = namedColumn(table, `${questionId}_Answer`);
    const finding = questionError(questionId);
    errors.push(fail(1, label ?? `${questionId}_Answer`, finding.rule, finding.message));
  }
  return errors;
}
export function checkSelectedAnswers(table, questionIds, options) {
  const errors = [];
  for (const questionId of questionIds) {
    const columnName = namedColumn(table, `${questionId}_Answer`);
    if (columnName === undefined) continue;
    const position = table.column(columnName);
    const candidates = options.get(questionId) ?? [];
    collectFindings(errors, table, position, (record) => {
      const raw = Table.at(record, position).trim();
      return raw === '' ? null : answerTextError(questionId, raw, candidates);
    });
  }
  return errors;
}
export function checkJudgements(table, questionIds) {
  const errors = [];
  for (const questionId of questionIds) {
    const certaintyName = namedColumn(table, `${questionId}_Certainty`);
    const toleranceName = namedColumn(table, `${questionId}_Tolerance`);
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
export function checkFamilies(table, families) {
  const position = table.column('Denomination_Family');
  if (position < 0) return [];
  const errors = [];
  collectFindings(errors, table, position, (record) =>
    familyError(Table.at(record, position).trim(), families),
  );
  return errors;
}
export function checkActiveDescriptions(table) {
  const activePosition = table.column('Is_Active');
  const descriptionPosition = table.column('Description');
  if (activePosition < 0 || descriptionPosition < 0) return [];
  const errors = [];
  collectFindings(errors, table, descriptionPosition, (record) =>
    activeDescriptionError(
      Table.at(record, activePosition),
      Table.at(record, descriptionPosition).trim(),
    ),
  );
  return errors;
}
export function familyNames(table) {
  const position = table.column('Family_Name');
  if (position < 0) return new Set();
  return new Set(
    table.records
      .map((record) => Table.at(record, position).trim())
      .filter((name) => name !== ''),
  );
}
