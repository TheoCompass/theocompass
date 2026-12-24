import { Table } from './table.js';
import { fail, answerOptionsPairingError, answerScoringPairingError } from '../../../shared/rules/index.js';
export function checkAnswerPairing(table, kind) {
  const errors = [];
  const seen = new Map();
  const collect = (source, role) => {
    const position = source.column('Answer_ID');
    if (position < 0) return;
    const label = source.labels[position];
    for (const record of source.records) {
      const id = Table.at(record, position).trim();
      if (id === '') {
        errors.push(fail(record.line, label, 'answer_option_scoring_pairing', `${role} id is empty`));
        continue;
      }
      const key = `${role}:${id}`;
      const entry = seen.get(key);
      if (entry === undefined) {
        seen.set(key, { count: 1, lines: [record.line], column: label });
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
  if (kind === 'answer_matrix' || kind === 'answer_options') collect(table, 'answer_options');
  if (kind === 'answer_scoring') collect(table, 'answer_scoring');
  const optionRows = [...seen.entries()].filter(([key]) => key.startsWith('answer_options:'));
  const scoreRows = [...seen.entries()].filter(([key]) => key.startsWith('answer_scoring:'));
  const scoreIds = new Set(scoreRows.map(([key]) => key.slice('answer_scoring:'.length)));
  const optionIds = new Set(optionRows.map(([key]) => key.slice('answer_options:'.length)));
  for (const [key, entry] of optionRows) {
    if (scoreRows.length === 0) continue;
    const finding = answerScoringPairingError(key.slice('answer_options:'.length), scoreIds.has(key.slice('answer_options:'.length)));
    if (finding !== null) errors.push(fail(entry.lines[0], entry.column, finding.rule, finding.message));
  }
  for (const [key, entry] of scoreRows) {
    if (optionRows.length === 0) continue;
    const id = key.slice('answer_scoring:'.length);
    const finding = answerOptionsPairingError(id, optionIds.has(id));
    if (finding !== null) errors.push(fail(entry.lines[0], entry.column, finding.rule, finding.message));
  }
  return errors;
}
export function compareOptionAndScoringIds(options, scoring) {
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
    if (id === '' || scoringIds.has(id) || scoring.records.length === 0) continue;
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
    if (id === '' || optionIds.has(id) || options.records.length === 0) continue;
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
