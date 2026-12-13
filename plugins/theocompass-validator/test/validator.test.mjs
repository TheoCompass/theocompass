/**
 * Behaviour tests for the validation pipeline.
 *
 * Run with `node --test test/validator.test.mjs`. These import only the
 * plain-Node modules, so they work without the Harness runtime.
 */

import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AXES as AXIS_TABLE,
  CERTAINTY_VALUES,
  TOLERANCE_VALUES,
  detectKind,
  normalize,
} from '../lib/schema.js';
import {
  AXIS_KEYS,
  CERTAINTY_LABELS,
  TOLERANCE_LABELS,
} from '../../../shared/rules/labels.js';
import { parseDelimited } from '../lib/csv.js';
import { loadTable } from '../lib/table.js';
import { splitMultiSelect } from '../lib/rules.js';
import { validateFile } from '../lib/validate.js';

const AXES = [...AXIS_KEYS];

const ROOT = join(import.meta.dirname, '..');
const DATA = join(ROOT, '..', '..', 'data');
const TSV = join(DATA, 'TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv');
const MATRIX = join(DATA, 'TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv');
const HIDDEN = join(DATA, 'TheoCompass (v2.0) - Hidden Dimensions.csv');
const QUESTIONS = join(DATA, 'TheoCompass (v2.0) - QUESTION_MASTER.csv');

const roots = [];
after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** Fresh temp folder, removed after the suite. */
function tempDir() {
  const root = mkdtempSync(join(tmpdir(), 'tcv-'));
  roots.push(root);
  return root;
}

/** Write a file, creating parent folders. */
function write(path, text) {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, text);
}

/** CSV-quote one field the way Excel does. */
function field(value) {
  const text = String(value ?? '');
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Build CSV text from a header and rows. */
function csv(header, rows, delimiter = ',') {
  return `${[header, ...rows].map((row) => row.map(field).join(delimiter)).join('\n')}\n`;
}

/** Axis value row, overriding named axes. */
function axes(overrides = {}) {
  return AXES.map((axis) => String(overrides[axis] ?? 50));
}

/** One answer-matrix row. */
function matrixRow(answerId, questionId, answer, overrides = {}) {
  return [answerId, questionId, answer, ...axes(overrides)];
}

/** Header for an answer table with all score axes. */
function matrixHeader() {
  return ['Answer_ID', 'Question_ID', 'Answer', ...AXES];
}

/** Header for a denominations matrix over the given question ids. */
function denominationHeader(questionIds) {
  return [
    'Denomination_ID',
    'Denomination_Name',
    'Denomination_Family',
    'Founded_Year',
    'Founded_Century',
    'Region_Origin',
    'Is_Active',
    'Est_Members_Global',
    'Description',
    'Major_Proponents',
    ...questionIds.flatMap((id) => [`${id}_Answer`, `${id}_Certainty`, `${id}_Tolerance`]),
  ];
}

/** One denomination row for the given question ids. */
function denominationRow(id, name, family, active, description, answers, judgements = {}) {
  const cells = [id, name, family, 1900, '20th', 'Europe', active, 1000, description, 'Founder'];
  for (const questionId of Object.keys(answers)) {
    const judgement = judgements[questionId] ?? {};
    cells.push(
      answers[questionId] ?? '',
      judgement.certainty ?? 'Certain',
      judgement.tolerance ?? 'Discerning',
    );
  }
  return cells;
}

/** Write the reference files a denominations fixture needs. */
function writeDenominationRefs(root, { questionIds, answersByQuestion, families, activeQuestions }) {
  write(
    join(root, 'questions.csv'),
    csv(['Question_ID', 'Full_Question'], questionIds.map((id) => [id, `Question ${id}?`])),
  );
  const familyRows = (families ?? ['Protestant', 'Catholic']).map((name, index) => [
    `FAM_${index + 1}`,
    name,
  ]);
  write(join(root, 'families.csv'), csv(['Family_ID', 'Family_Name'], familyRows));
  const rows = [];
  for (const [questionId, texts] of Object.entries(answersByQuestion ?? {})) {
    texts.forEach((text, index) => {
      rows.push(matrixRow(`${questionId}_A${index + 1}`, questionId, text));
    });
  }
  if (rows.length > 0) {
    write(join(root, 'matrix.csv'), csv(matrixHeader(), rows));
  }
  void activeQuestions;
}

describe('one definition of the label and axis sets', () => {
  it('schema name sets are the shared sets, not copies', () => {
    assert.deepEqual([...CERTAINTY_VALUES], [...CERTAINTY_LABELS]);
    assert.deepEqual([...TOLERANCE_VALUES], [...TOLERANCE_LABELS]);
  });

  it('the stored axis table follows the shared key order', () => {
    assert.deepEqual(AXIS_TABLE.map((axis) => axis.canonical), [...AXIS_KEYS]);
    for (const axis of AXIS_TABLE) {
      assert.ok(axis.aliases.length > 0, `${axis.canonical} lost its aliases`);
    }
  });
});

describe('RFC 4180 reader', async () => {
  it('keeps quoted delimiters, doubled quotes and newlines inside one field', async () => {
    const root = tempDir();
    const path = join(root, 'questions.csv');
    write(
      path,
      'Question_ID,Full_Question,Description\n' +
        'Q1,"Water, Spirit (both)","line one\nline two"\n' +
        'Q2,"He said ""yes""",Plain\n',
    );
    const table = loadTable(path);
    assert.equal(table.rowCount, 2);
    assert.equal(table.records[0].fields[1], 'Water, Spirit (both)');
    assert.equal(table.records[0].fields[2], 'line one\nline two');
    assert.equal(table.records[1].fields[1], 'He said "yes"');
    assert.equal(table.records[1].line, 4, 'the embedded newline must not shift row numbering');
  });

  it('keeps a prose quote inside an unquoted field as literal text', async () => {
    const parsed = parseDelimited('A,B\nx,The "Word" of God\n', ',');
    assert.equal(parsed.syntax.length, 0, 'prose quotes are not structural errors');
    assert.equal(parsed.records[0].fields[1], 'The "Word" of God');
  });

  it('reports text after a closing quote', async () => {
    const parsed = parseDelimited('A,B\nx,"said"more,y\n', ',');
    assert.equal(parsed.syntax.length, 1);
    assert.match(parsed.syntax[0].message, /after a closing quote/);
  });

  it('reports an unterminated quoted field once', async () => {
    const parsed = parseDelimited('A,B\n"unterminated,2\n3,4\n', ',');
    assert.equal(parsed.syntax.length, 1);
    assert.equal(parsed.syntax[0].line, 2);
    assert.match(parsed.syntax[0].message, /unterminated/);
  });

  it('reads the canonical TSV export as tab separated', async () => {
    const table = loadTable(TSV);
    assert.equal(table.delimiterName, 'tab');
    assert.equal(table.rowCount, 230);
    assert.equal(table.labels[0], 'Denomination_ID');
  });

  it('strips a UTF-8 BOM from the first header cell', async () => {
    const root = tempDir();
    const path = join(root, 'bom.csv');
    write(path, '\uFEFFQuestion_ID,Full_Question\nQ1,Text\n');
    const table = loadTable(path);
    assert.equal(table.labels[0], 'Question_ID');
    assert.equal(detectKind(table.labels), 'questions');
  });
});

describe('dataset detection', async () => {
  it('recognises every master table by its header', async () => {
    assert.equal(normalize('Question ID'), 'questionid');
    assert.equal(detectKind(['Question_ID', 'Full_Question']), 'questions');
    assert.equal(detectKind(['Answer_ID', 'Question_ID', 'Answer', ...AXES]), 'answer_matrix');
    assert.equal(detectKind(['Answer_ID', 'Question_ID', 'Answer']), 'answer_options');
    assert.equal(detectKind(['Answer_ID', ...AXES]), 'answer_scoring');
    assert.equal(
      detectKind(['Category', 'Question_ID', 'Question_Full_Text', ...AXES]),
      'hidden_dimensions',
    );
    assert.equal(detectKind(['Denomination_ID', 'Denomination_Name']), 'denominations');
    assert.equal(detectKind(['Family_ID', 'Family_Name']), 'families');
    assert.equal(detectKind(['Name', 'Value']), 'unknown');
  });

  it('detects the real exports', async () => {
    assert.equal(detectKind(loadTable(TSV).labels), 'denominations');
    assert.equal(detectKind(loadTable(MATRIX).labels), 'answer_matrix');
    assert.equal(detectKind(loadTable(HIDDEN).labels), 'hidden_dimensions');
    assert.equal(detectKind(loadTable(QUESTIONS).labels), 'questions');
  });
});

describe('answer option / scoring pairing', async () => {
  it('flags a duplicated answer id inside one matrix', async () => {
    const root = tempDir();
    const path = join(root, 'matrix.csv');
    write(
      path,
      csv(matrixHeader(), [
        matrixRow('A1', 'Q1', 'Yes'),
        matrixRow('A1', 'Q1', 'Yes again'),
      ]),
    );
    const result = await validateFile(path);
    const duplicates = result.errors.filter((error) => error.rule === 'answer_option_scoring_pairing');
    assert.equal(duplicates.length, 1);
    assert.deepEqual({ row: duplicates[0].row, column: duplicates[0].column }, { row: 3, column: 'Answer_ID' });
    assert.match(duplicates[0].message, /already appears on line 2/);
  });

  it('compares separate option and scoring exports in both directions', async () => {
    const root = tempDir();
    const options = join(root, 'options.csv');
    write(
      options,
      csv(['Answer_ID', 'Question_ID', 'Answer'], [
        ['A1', 'Q1', 'Yes'],
        ['A2', 'Q1', 'No'],
      ]),
    );
    write(join(root, 'scoring.csv'), csv(['Answer_ID', ...AXES], [['A1', ...axes()], ['A9', ...axes()]]));
    const result = await validateFile(options);
    const pairing = result.errors.filter((error) => error.rule === 'answer_option_scoring_pairing');
    const messages = pairing.map((error) => error.message);
    assert.ok(messages.some((message) => /A2.*no answer_scoring row/.test(message)));
    assert.ok(messages.some((message) => /A9.*no answer_options row/.test(message)));
    assert.equal(pairing.find((error) => /A2/.test(error.message)).row, 3);
  });
});

describe('denomination rules', async () => {
  it('flags a selected question id that is absent from questions.id', async () => {
    const root = tempDir();
    const questionIds = ['GOD_01', 'GOD_04'];
    const path = join(root, 'denominations.csv');
    write(
      path,
      csv(denominationHeader(questionIds), [
        denominationRow('DENOM_1', 'One', 'Protestant', '1', 'A tradition', { GOD_01: 'Yes', GOD_04: 'No' }),
      ]),
    );
    writeDenominationRefs(root, {
      questionIds: ['GOD_01'],
      answersByQuestion: { GOD_01: ['Yes', 'No'], GOD_04: ['Yes', 'No'] },
      families: ['Protestant'],
    });
    const result = await validateFile(path);
    const missing = result.errors.filter((error) => error.rule === 'denomination_question_exists');
    assert.equal(missing.length, 1);
    assert.deepEqual({ row: missing[0].row, column: missing[0].column }, { row: 1, column: 'GOD_04_Answer' });
    assert.match(missing[0].message, /GOD_04/);
  });

  it('flags answer texts with no option and accepts comma-joined selections', async () => {
    const root = tempDir();
    const path = join(root, 'denominations.csv');
    write(
      path,
      csv(denominationHeader(['SAC_01']), [
        denominationRow('DENOM_1', 'One', 'Protestant', '1', 'A tradition', { SAC_01: 'Baptism, Communion' }),
        denominationRow('DENOM_2', 'Two', 'Protestant', '1', 'A tradition', { SAC_01: 'Baptism only' }),
      ]),
    );
    writeDenominationRefs(root, {
      questionIds: ['SAC_01'],
      answersByQuestion: { SAC_01: ['Baptism', 'Communion', 'Baptism only, with water'] },
      families: ['Protestant'],
    });
    const result = await validateFile(path);
    const mismatches = result.errors.filter(
      (error) => error.rule === 'denomination_answer_text_matches_option',
    );
    assert.equal(mismatches.length, 1);
    assert.deepEqual({ row: mismatches[0].row, column: mismatches[0].column }, { row: 3, column: 'SAC_01_Answer' });
    assert.equal(splitMultiSelect('Baptism, Communion', ['Baptism', 'Communion'])?.length, 2);
    assert.equal(splitMultiSelect('Baptism only', ['Baptism', 'Communion']), null);
  });

  it('enforces the certainty and tolerance vocabularies', async () => {
    const root = tempDir();
    const path = join(root, 'denominations.csv');
    const answers = { GOD_01: 'Yes' };
    write(
      path,
      csv(denominationHeader(['GOD_01']), [
        denominationRow('D1', 'One', 'Protestant', '1', 'Desc', answers, {
          GOD_01: { certainty: 'Certain', tolerance: 'Discerning' },
        }),
        denominationRow('D2', 'Two', 'Protestant', '1', 'Desc', answers, {
          GOD_01: { certainty: 'Prety Sure', tolerance: 'Tolerant' },
        }),
        denominationRow('D3', 'Three', 'Protestant', '1', 'Desc', answers, {
          GOD_01: { certainty: '', tolerance: '' },
        }),
        denominationRow('D4', 'Four', 'Protestant', '1', 'Desc', answers, {
          GOD_01: { certainty: 'Unsure', tolerance: '' },
        }),
      ]),
    );
    writeDenominationRefs(root, {
      questionIds: ['GOD_01'],
      answersByQuestion: { GOD_01: ['Yes'] },
      families: ['Protestant'],
    });
    const result = await validateFile(path);
    const certainty = result.errors.filter((error) => error.rule === 'certainty_allowed');
    const tolerance = result.errors.filter((error) => error.rule === 'tolerance_allowed');
    assert.equal(certainty.length, 2, 'unknown "Prety Sure" and unsupported "Unsure"');
    assert.match(certainty[0].message, /Did you mean "Pretty Sure"/);
    assert.deepEqual(tolerance.map((error) => error.row), [3, 5]);
    assert.match(tolerance[0].message, /allowed: Discerning, Charitable, Extremely Accepting, Opposed, Salvation issue/);
    assert.ok(!result.errors.some((error) => error.row === 4), 'a fully blank triplet is not an error');
  });

  it('flags unknown families and empty active descriptions', async () => {
    const root = tempDir();
    const path = join(root, 'denominations.csv');
    const answers = { GOD_01: 'Yes' };
    write(
      path,
      csv(denominationHeader(['GOD_01']), [
        denominationRow('D1', 'One', 'Protestant', '1', 'A tradition', answers),
        denominationRow('D2', 'Two', 'Atlantean', '1', 'Other', answers),
        denominationRow('D3', 'Three', 'Protestant', '1', '', answers),
        denominationRow('D4', 'Four', 'Protestant', '0', '', answers),
      ]),
    );
    writeDenominationRefs(root, {
      questionIds: ['GOD_01'],
      answersByQuestion: { GOD_01: ['Yes'] },
      families: ['Protestant'],
    });
    const result = await validateFile(path);
    const families = result.errors.filter((error) => error.rule === 'denomination_family_known');
    const blanks = result.errors.filter((error) => error.rule === 'active_description_empty');
    assert.equal(families.length, 1);
    assert.deepEqual({ row: families[0].row, column: families[0].column }, { row: 3, column: 'Denomination_Family' });
    assert.equal(blanks.length, 1);
    assert.deepEqual({ row: blanks[0].row, column: blanks[0].column }, { row: 4, column: 'Description' });
  });
});

describe('axis columns', async () => {
  it('flags non-numeric and out-of-range values with their column', async () => {
    const root = tempDir();
    const path = join(root, 'matrix.csv');
    write(
      path,
      csv(matrixHeader(), [
        matrixRow('A1', 'Q1', 'Yes'),
        matrixRow('A2', 'Q1', 'No', { Super_Nat: 'abc' }),
        matrixRow('A3', 'Q1', 'Maybe', { Cult_Sep_Eng: '150' }),
        matrixRow('A4', 'Q1', 'Other', { Cleric_Egal: '-3' }),
      ]),
    );
    const result = await validateFile(path);
    const flagged = result.errors
      .filter((error) => error.rule === 'axis_numeric' || error.rule === 'axis_range')
      .map((error) => [error.row, error.column, error.rule]);
    assert.deepEqual(flagged, [
      [3, 'Super_Nat', 'axis_numeric'],
      [4, 'Cult_Sep_Eng', 'axis_range'],
      [5, 'Cleric_Egal', 'axis_range'],
    ]);
  });

  it('accepts an explicit N/A axis marker in any case', async () => {
    const root = tempDir();
    const path = join(root, 'matrix.csv');
    write(
      path,
      csv(matrixHeader(), [
        matrixRow('A1', 'Q1', 'Yes', { Super_Nat: 'N/A' }),
        matrixRow('A2', 'Q1', 'No', { Super_Nat: 'n/a' }),
        matrixRow('A3', 'Q1', 'Maybe', { Super_Nat: ' N/a ' }),
      ]),
    );
    const result = await validateFile(path);
    assert.equal(result.ok, true, result.summary);
    assert.deepEqual(result.errors, []);
  });

  it('reports a missing axis column at the header row', async () => {
    const root = tempDir();
    const path = join(root, 'matrix.csv');
    const header = ['Answer_ID', 'Question_ID', 'Answer', ...AXES.filter((axis) => axis !== 'Super_Nat')];
    write(path, csv(header, [matrixRow('A1', 'Q1', 'Yes').slice(0, header.length)]));
    const result = await validateFile(path);
    const missing = result.errors.filter((error) => error.rule === 'axis_columns_missing');
    assert.equal(missing.length, 1);
    assert.equal(missing[0].row, 1);
    assert.equal(missing[0].column, 'Super_Nat');
  });

  it('validates an optional thirteenth score column when present', async () => {
    const root = tempDir();
    const path = join(root, 'matrix.csv');
    write(path, csv([...matrixHeader(), 'Denom_Fam_Score'], [matrixRow('A1', 'Q1', 'Yes').concat('101')]));
    const result = await validateFile(path);
    const outOfRange = result.errors.filter((error) => error.rule === 'axis_range');
    assert.equal(outOfRange.length, 1);
    assert.equal(outOfRange[0].column, 'Denom_Fam_Score');
  });
});

describe('file handling', async () => {
  it('reports row-width mismatches', async () => {
    const root = tempDir();
    const path = join(root, 'rows.csv');
    write(path, 'Question_ID,Full_Question,Category\nQ1,Text\nQ2,"a, b",Cat\nQ3,Text,Cat,extra\n');
    const result = await validateFile(path);
    const widths = result.errors.filter((error) => error.rule === 'csv_column_count');
    assert.deepEqual(widths.map((error) => error.row), [2, 4]);
  });

  it('rejects an empty path and a missing file', async () => {
    const empty = await validateFile('');
    assert.equal(empty.ok, false);
    assert.equal(empty.errors[0].rule, 'empty_file_path');
    const missing = await validateFile(join(tempDir(), 'nope.csv'));
    assert.equal(missing.errors[0].rule, 'file_unreadable');
    assert.equal(missing.errors[0].row, 0);
  });

  it('rejects a header it does not recognise', async () => {
    const root = tempDir();
    const path = join(root, 'random.csv');
    write(path, 'Name,Value\nalpha,1\n');
    const result = await validateFile(path);
    assert.equal(result.ok, false);
    assert.equal(result.errors[0].rule, 'unrecognized_dataset');
    assert.equal(result.errors[0].row, 0);
  });

  it('caps a runaway error list and says so', async () => {
    const root = tempDir();
    const path = join(root, 'matrix.csv');
    const rows = [];
    for (let index = 0; index < 600; index += 1) {
      rows.push(matrixRow(`A${index}`, 'Q1', 'Yes', { Super_Nat: 'oops' }));
    }
    write(path, csv(matrixHeader(), rows));
    const result = await validateFile(path);
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 500);
    assert.match(result.summary, /Showing the first 500/);
    assert.match(result.summary, /600 errors/);
  });
});

describe('real exports', async () => {
  it('accepts the corrected TSV export', async () => {
    const result = await validateFile(TSV);
    assert.equal(result.ok, true, result.summary);
    assert.deepEqual(result.errors, []);
  });

  it('accepts the seven N/A axis cells in the answer matrix as not applicable', async () => {
    const result = await validateFile(MATRIX);
    assert.equal(result.ok, true);
    assert.deepEqual(result.errors, []);
  });

  it('accepts the hidden dimensions, questions and families exports', async () => {
    for (const path of [HIDDEN, QUESTIONS, join(DATA, 'TheoCompass (v2.0) - FAMILIES.csv')]) {
      const result = await validateFile(path);
      assert.equal(result.ok, true, `${path}: ${result.summary}`);
      assert.deepEqual(result.errors, []);
    }
  });

  it('does not crash on the quiz sequence or the roadmap', async () => {
    const sequence = await validateFile(join(DATA, 'TheoCompass (v2.0) - QUIZ_SEQUENCE.csv'));
    assert.equal(sequence.errors.length, 0, sequence.summary);
  });
});
