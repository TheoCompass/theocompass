import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import {
  DEFAULT_PARAMS,
  buildProfiles,
  buildQuestionModel,
  loadData,
  scoreMatrix,
  spearman,
} from './calibrate_scoring.mjs';
import { calibrateMatchPercentage } from '../shared/rules/match-calibration.js';

const require = createRequire(import.meta.url);
const {
  applyBlankPolicyToTsv, cellCategory, computeRawStats, diffSnapshots,
  matrixSummary, compareMatrices, compareQuestionMeans, compareProfiles, familyMetrics,
  compareAnswerIds, factorCombinations, twoFactorEffects, multiFactorEffects,
  mixParameterFiles, DATA_FILES,
} = require('./lib/data-eval.js');

const row = (id, q1, q2) => ({
  Denomination_ID: id,
  Q1_Answer: q1[0], Q1_Certainty: q1[1], Q1_Tolerance: q1[2],
  Q2_Answer: q2[0], Q2_Certainty: q2[1], Q2_Tolerance: q2[2],
});
const snapshot = (rows) => ({
  rows,
  sequences: [
    { Question_ID: 'Q1', Include_Quick: 'TRUE' },
    { Question_ID: 'Q2', Include_Quick: 'TRUE' },
  ],
  hidden: [
    { Question_ID: 'Q1', Theol_Cons_Lib: '60', Social_Cons_Lib: '0' },
    { Question_ID: 'Q2', Theol_Cons_Lib: '0', Social_Cons_Lib: '40' },
  ],
  scoring: [
    { Answer_ID: 'Q1_A1', Question_ID: 'Q1', Answer: 'Yes', Theol_Cons_Lib: '70', Full_Description: 'a', Theological_Label: 'L' },
    { Answer_ID: 'Q2_A1', Question_ID: 'Q2', Answer: 'No', Theol_Cons_Lib: '30', Full_Description: 'b', Theological_Label: 'M' },
  ],
});

test('blank policy converts only cells where answer, certainty and tolerance are all empty', () => {
  const text = [
    'Denomination_ID\tQ1_Answer\tQ1_Certainty\tQ1_Tolerance\tQ2_Answer\tQ2_Certainty\tQ2_Tolerance',
    'D1\t\t\t\tYes\tCertain\tCharitable',
    'D2\tNo\tPretty Sure\tDiscerning\t\tNot Sure\tDiscerning',
    'D3\t\tCertain\tOpposed\tMaybe\t\t',
    '',
  ].join('\r\n');
  const result = applyBlankPolicyToTsv(text);
  assert.equal(result.converted, 1);
  assert.match(result.text, /D1\t\tNot Sure\tDiscerning\tYes\tCertain\tCharitable\r\n/);
  assert.match(result.text, /D2\tNo\tPretty Sure\tDiscerning\t\tNot Sure\tDiscerning\r\n/);
  assert.match(result.text, /D3\t\tCertain\tOpposed\tMaybe\t\t\r\n/);
});

test('cell categories follow canonical silence pairs', () => {
  const r = row('D1', ['', '', ''], ['', 'Not Sure', 'Discerning']);
  assert.equal(cellCategory(r, 'Q1'), 'blank');
  assert.equal(cellCategory(r, 'Q2'), 'apathetic');
  assert.equal(cellCategory(row('D2', ['', 'Certain', 'Opposed'], ['', 'Not Sure', '']), 'Q2'), 'invalid');
  assert.equal(cellCategory(row('D3', ['Yes', '', ''], ['', '', '']), 'Q1'), 'answer');
});

test('raw stats and snapshot diff count answers, blanks, silences, hidden cells and scoring changes', () => {
  const oldSnapshot = snapshot([
    row('D1', ['', '', ''], ['Yes', 'Pretty Sure', 'Discerning']),
    row('D2', ['', 'Certain', 'Opposed'], ['', 'Not Sure', 'Discerning']),
  ]);
  const newSnapshot = snapshot([
    row('D1', ['Maybe', 'Leaning', 'Charitable'], ['Yes', 'Pretty Sure', 'Discerning']),
    row('D2', ['', 'Certain', 'Opposed'], ['', 'Not Sure', 'Discerning']),
  ]);
  const stats = computeRawStats(oldSnapshot, 'quick');
  assert.equal(stats.cells, 4);
  assert.equal(stats.answers, 1);
  assert.equal(stats.fullBlanks, 1);
  assert.equal(stats.apatheticSilences, 1);
  assert.equal(stats.hostileSilences, 1);
  assert.equal(stats.hidden.nonzeroWeights, 2);
  assert.equal(stats.hidden.totalWeight, 100);
  const diff = diffSnapshots(oldSnapshot, newSnapshot, 'quick');
  assert.equal(diff.diff.cellsCompared, 4);
  assert.equal(diff.diff.changedCells, 1);
  assert.equal(diff.diff.changedAnswer, 1);
  assert.equal(diff.diff.changedCertainty, 1);
  assert.equal(diff.diff.changedTolerance, 1);
  assert.equal(diff.diff.transitions['blank->answer'], 1);
  assert.equal(diff.diff.scoringAddedRows, 0);
  assert.equal(diff.diff.scoringRemovedRows, 0);
});

test('scoring diff keys rows by Answer_ID even when answer text changes', () => {
  const oldSnapshot = snapshot([]);
  const newSnapshot = snapshot([]);
  oldSnapshot.scoring = [{ Answer_ID: 'Q1_A1', Question_ID: 'Q1', Answer: 'Yes', Theol_Cons_Lib: '70', Full_Description: 'a', Theological_Label: 'L' }];
  newSnapshot.scoring = [
    { Answer_ID: 'Q1_A1', Question_ID: 'Q1', Answer: 'Yes, revised', Theol_Cons_Lib: '75', Full_Description: 'a', Theological_Label: 'L' },
    { Answer_ID: 'Q2_A1', Question_ID: 'Q2', Answer: 'New', Theol_Cons_Lib: '30', Full_Description: 'b', Theological_Label: 'M' },
  ];
  const diff = diffSnapshots(oldSnapshot, newSnapshot, 'quick');
  assert.equal(diff.diff.scoringCommonRows, 1);
  assert.equal(diff.diff.scoringAddedRows, 1);
  assert.equal(diff.diff.scoringRemovedRows, 0);
  assert.equal(diff.diff.scoringAxisChangedCells, 1);
  assert.equal(diff.diff.scoringAnswerTextChanged, 1);
});

test('matrix summaries and comparisons use off-diagonal pairs and align by denomination id', () => {
  const oldMatrix = { ids: ['A', 'B', 'C'], values: [[100, 80, 60], [80, 100, 70], [60, 70, 100]] };
  const newMatrix = { ids: ['A', 'B', 'C'], values: [[100, 90, 50], [90, 100, 80], [50, 80, 100]] };
  const summary = matrixSummary(oldMatrix);
  assert.equal(summary.n, 3);
  assert.equal(summary.mean, 70);
  const comparison = compareMatrices(oldMatrix, newMatrix, 2);
  assert.equal(comparison.pairCount, 3);
  assert.equal(comparison.delta.up, 2);
  assert.equal(comparison.delta.down, 1);
  assert.equal(comparison.pearson, 0.9608);
  const b = comparison.byDenom.find(d => d.id === 'B');
  assert.equal(b.oldMean, 75);
  assert.equal(b.newMean, 85);
  assert.equal(b.delta, 10);
});

test('question and profile comparisons emit aligned deltas', () => {
  const questions = compareQuestionMeans({ quick: { Q1: 60, Q2: 80 } }, { quick: { Q1: 70, Q2: 75 } }, 'quick');
  assert.equal(questions.mostIncreased[0].qid, 'Q1');
  assert.equal(questions.mostDecreased[0].qid, 'Q2');
  const profiles = (score, answered) => ({ denominations: { D1: { denomination: { id: 'D1', family: 'F' }, perQuestion: { Q1: { answered } }, modes: { quick: { certaintyScore: score, toleranceScore: 50, dimCoords: { dim: score } } } } } });
  const comparison = compareProfiles(profiles(50, true), profiles(60, false), 'quick', ['Q1']);
  assert.equal(comparison.dims[0].meanDelta, 10);
  assert.equal(comparison.certainty.meanDelta, 10);
  assert.equal(comparison.answered.oldSum, 1);
  assert.equal(comparison.answered.newSum, 0);
  assert.equal(comparison.answered.sumDelta, -1);
});

test('family metrics measure same-family neighbors and within-minus-between gap', () => {
  const matrix = { ids: ['A', 'B', 'C'], values: [[100, 90, 20], [90, 100, 30], [20, 30, 100]] };
  const families = { A: 'F1', B: 'F1', C: 'F2' };
  const metrics = familyMetrics(matrix, families, 2);
  assert.equal(metrics.labeledDenominations, 3);
  assert.equal(metrics.top1SameFamilyRate, 2 / 3);
  assert.equal(metrics.withinFamilyMean, 90);
  assert.equal(metrics.betweenFamilyMean, 25);
  assert.equal(metrics.gap, 65);
});

test('Answer_ID comparison separates catalogue changes from selected-option changes', () => {
  const oldSnapshot = snapshot([
    row('D1', ['Yes', 'Certain', 'Discerning'], ['Maybe', 'Leaning', 'Discerning']),
    row('D2', ['No, revised', 'Pretty Sure', 'Opposed'], ['', '', '']),
  ]);
  const newSnapshot = snapshot([
    row('D1', ['Yes, updated', 'Certain', 'Discerning'], ['Maybe', 'Leaning', 'Discerning']),
    row('D2', ['New option', 'Pretty Sure', 'Opposed'], ['', '', '']),
  ]);
  oldSnapshot.scoring = [
    { Answer_ID: 'Q1_A1', Question_ID: 'Q1', Answer: 'Yes', Theol_Cons_Lib: '70', Full_Description: 'old', Theological_Label: 'L' },
    { Answer_ID: 'Q1_A2', Question_ID: 'Q1', Answer: 'No, revised', Theol_Cons_Lib: '30', Full_Description: 'same', Theological_Label: 'M' },
    { Answer_ID: 'Q2_B1', Question_ID: 'Q2', Answer: 'Maybe', Theol_Cons_Lib: '50', Full_Description: 'same', Theological_Label: 'N' },
  ];
  newSnapshot.scoring = [
    { Answer_ID: 'Q1_A1', Question_ID: 'Q1', Answer: 'Yes, updated', Theol_Cons_Lib: '75', Full_Description: 'old', Theological_Label: 'L' },
    { Answer_ID: 'Q1_A2', Question_ID: 'Q1', Answer: 'No, revised', Theol_Cons_Lib: '30', Full_Description: 'same', Theological_Label: 'M' },
    { Answer_ID: 'Q1_A3', Question_ID: 'Q1', Answer: 'New option', Theol_Cons_Lib: '10', Full_Description: 'added', Theological_Label: 'N' },
    { Answer_ID: 'Q2_B1', Question_ID: 'Q2', Answer: 'Maybe', Theol_Cons_Lib: '50', Full_Description: 'same', Theological_Label: 'N' },
  ];
  const out = compareAnswerIds(oldSnapshot, newSnapshot, 'quick');
  assert.deepEqual(out.catalog.addedIds, ['Q1_A3']);
  assert.deepEqual(out.catalog.removedIds, []);
  assert.equal(out.catalog.commonRows, 3);
  assert.equal(out.catalog.changedRows.answerText, 1);
  assert.equal(out.catalog.axisChangedRows, 1);
  assert.equal(out.catalog.axisChangedCells, 1);
  assert.equal(out.selected.cellsCompared, 4);
  assert.equal(out.selected.same, 3);
  assert.equal(out.selected.changed, 1);
  assert.equal(out.selected.idAdditions, 1);
  assert.equal(out.selected.idRemovals, 1);
  assert.equal(out.selected.oldEmpty, 1);
  assert.equal(out.selected.newEmpty, 1);
  assert.equal(out.selected.unmatchedOld, 0);
  assert.equal(out.selected.unmatchedNew, 0);
  assert.equal(out.selected.byQuestion.Q1.changed, 1);
});

test('two-factor combinations and effect decomposition use baseline-first coding', () => {
  const groups = [{ label: 'first', keys: ['a', 'b'] }, { label: 'second', keys: ['c'] }];
  assert.deepEqual(factorCombinations(groups).map(item => item.code), ['00', '10', '01', '11']);
  const effects = twoFactorEffects({ '00': 60, '10': 66, '01': 62, '11': 70 });
  assert.equal(effects.firstAlone, 6);
  assert.equal(effects.secondAlone, 2);
  assert.equal(effects.bothDelta, 10);
  assert.equal(effects.interaction, 2);
  assert.equal(effects.firstMainEffect, 7);
  assert.equal(effects.secondMainEffect, 3);
  assert.equal(twoFactorEffects({ '00': 60, '10': 66, '01': 62 }), null);
});

test('parameter mixing swaps certainty and tolerance only on commonly answered cells', () => {
  const header = 'Denomination_ID\tQ1_Answer\tQ1_Certainty\tQ1_Tolerance\tQ2_Answer\tQ2_Certainty\tQ2_Tolerance';
  const oldFiles = {
    [DATA_FILES.doctrines]: `${header}\nD1\tOld A\tCertain\tOpposed\t\t\t\n`,
    [DATA_FILES.scoring]: 'old-matrix',
    [DATA_FILES.hidden]: 'old-hidden',
  };
  const newFiles = {
    [DATA_FILES.doctrines]: `${header}\nD1\tNew A\tPretty Sure\tCharitable\tYes\tNot Sure\tDiscerning\n`,
    [DATA_FILES.scoring]: 'new-matrix',
    [DATA_FILES.hidden]: 'new-hidden',
  };
  const mixed = mixParameterFiles(oldFiles, newFiles, { answer: 0, certainty: 1, tolerance: 0, hidden: 1 });
  assert.equal(mixed.stats.bothAnswered, 1);
  assert.equal(mixed.stats.oneSideAnswered, 1);
  assert.equal(mixed.stats.bundleCells, 1);
  assert.deepEqual(String(mixed.files[DATA_FILES.doctrines]).split('\n')[1].split('\t'), [
    'D1', 'Old A', 'Pretty Sure', 'Opposed', '', '', '',
  ]);
  assert.equal(String(mixed.files[DATA_FILES.scoring]), 'old-matrix');
  assert.equal(String(mixed.files[DATA_FILES.hidden]), 'new-hidden');

  const newAnswered = mixParameterFiles(oldFiles, newFiles, { answer: 1, certainty: 0, tolerance: 0, hidden: 0 });
  assert.deepEqual(String(newAnswered.files[DATA_FILES.doctrines]).split('\n')[1].split('\t'), [
    'D1', 'New A', 'Certain', 'Opposed', 'Yes', 'Not Sure', 'Discerning',
  ]);
  assert.equal(String(newAnswered.files[DATA_FILES.scoring]), 'new-matrix');
  assert.equal(String(newAnswered.files[DATA_FILES.hidden]), 'old-hidden');
});

test('multi-factor effects average over contexts and report all pairwise interactions', () => {
  const factors = ['answer', 'certainty', 'tolerance', 'hidden'];
  const deltas = [6, 2, -1, 0.5];
  const values = {};
  for (let mask = 0; mask < 16; mask++) {
    const code = mask.toString(2).padStart(4, '0');
    values[code] = 60 + deltas.reduce((sum, delta, i) => sum + delta * Number(code[i]), 0) + Number(code[0]) * Number(code[1]);
  }
  const effects = multiFactorEffects(factors, values);
  assert.equal(effects.baseline, 60);
  assert.equal(effects.candidate, 60 + 6 + 2 - 1 + 0.5 + 1);
  assert.equal(effects.factors[0].mainEffect, 6.5);
  assert.equal(effects.factors[0].baselineAlone, 6);
  assert.equal(effects.factors[0].candidateUndo, 7);
  assert.equal(effects.factors[1].mainEffect, 2.5);
  assert.equal(effects.interactions[0].pair.join(','), 'answer,certainty');
  assert.equal(effects.interactions[0].effect, 1);
  assert.equal(effects.interactions.filter(item => Math.abs(item.effect) > 1e-9).length, 1);
  delete values['0110'];
  assert.equal(multiFactorEffects(factors, values), null);
});

test('power calibration preserves rank order across all 230 quick-mode denominations', () => {
  const data = loadData();
  const questions = buildQuestionModel(data, 'quick');
  const profiles = buildProfiles(data, questions, null);
  assert.equal(profiles.length, 230);
  // Compare at full precision: the live/output pipeline rounds to 2 decimal
  // places after calibrating, which can collapse near-equal scores into ties.
  const raw = scoreMatrix(profiles, profiles, questions, DEFAULT_PARAMS, {
    calibrated: false,
    rounded: false,
  });
  const calibrated = scoreMatrix(profiles, profiles, questions, DEFAULT_PARAMS, {
    rounded: false,
  });
  assert.equal(raw.length, 230);
  assert.equal(raw[0].length, 230);
  for (let i = 0; i < 230; i++) {
    const rawRow = Array.from(raw[i]);
    const calibratedRow = Array.from(calibrated[i]);
    assert.equal(spearman(rawRow, calibratedRow), 1, `rank order changed for row ${i}`);
    for (let j = 0; j < rawRow.length; j++) {
      assert.ok(
        Math.abs(calibratedRow[j] - calibrateMatchPercentage(rawRow[j])) < 1e-12,
        `calibrated score mismatch at [${i}][${j}]`
      );
    }
  }
});
