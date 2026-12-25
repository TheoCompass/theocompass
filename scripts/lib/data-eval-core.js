'use strict';
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');

const DATA_FILES = {
  doctrines: 'TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv',
  families: 'TheoCompass (v2.0) - FAMILIES.csv',
  hidden: 'TheoCompass (v2.0) - Hidden Dimensions.csv',
  questions: 'TheoCompass (v2.0) - QUESTION_MASTER.csv',
  sequences: 'TheoCompass (v2.0) - QUIZ_SEQUENCE.csv',
  scoring: 'TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv',
};
const DIM_COLUMNS = [
  'Theol_Cons_Lib', 'Social_Cons_Lib', 'Counter_Pro_Modernity', 'Supernatural_Natural',
  'Cultural_Sep_Eng', 'Clerical_Egal', 'Divine_Human_Agency', 'Communal_Individual',
  'Liturgical_Spontaneous', 'Sacramental_Functional', 'Literal_Critical', 'Intellectual_Experiential',
];
const SCORING_META = ['Answer_ID', 'Question_ID', 'Question_Full_Text', 'Answer', 'Full_Description', 'Theological_Label'];
const MODE_COLUMNS = { quick: 'Include_Quick', standard: 'Include_Standard', deep: 'Include_Deep' };

const { round } = require('./data-eval-util.js');

function readCsvFile(filePath, delimiter = ',') {
  return parse(fs.readFileSync(filePath, 'utf8'), {
    columns: true, skip_empty_lines: true, trim: true, delimiter, quote: delimiter === '\t' ? null : '"',
  });
}
function readSnapshotData(dataDir) {
  return {
    rows: readCsvFile(path.join(dataDir, DATA_FILES.doctrines), '\t'),
    families: readCsvFile(path.join(dataDir, DATA_FILES.families)),
    hidden: readCsvFile(path.join(dataDir, DATA_FILES.hidden)),
    questions: readCsvFile(path.join(dataDir, DATA_FILES.questions)),
    sequences: readCsvFile(path.join(dataDir, DATA_FILES.sequences)),
    scoring: readCsvFile(path.join(dataDir, DATA_FILES.scoring)),
  };
}
function snapshotFromFiles(files) {
  const read = (name, delimiter = ',') => parse(String(files[name] ?? ''), {
    columns: true, skip_empty_lines: true, trim: true, delimiter, quote: delimiter === '\t' ? null : '"',
  });
  return {
    rows: read(DATA_FILES.doctrines, '\t'),
    families: read(DATA_FILES.families),
    hidden: read(DATA_FILES.hidden),
    questions: read(DATA_FILES.questions),
    sequences: read(DATA_FILES.sequences),
    scoring: read(DATA_FILES.scoring),
  };
}
function denomId(row) { return row.Denomination_ID || row.Name; }
function qidsForMode(snapshot, mode) {
  const column = MODE_COLUMNS[mode];
  if (!column) throw new Error(`unknown mode: ${mode}`);
  return snapshot.sequences.filter(row => row[column] === 'TRUE').map(row => row.Question_ID);
}
function cellCategory(row, qid) {
  const answer = String(row[`${qid}_Answer`] ?? '').trim();
  const certainty = String(row[`${qid}_Certainty`] ?? '').trim();
  const tolerance = String(row[`${qid}_Tolerance`] ?? '').trim();
  if (answer) return 'answer';
  if (!certainty && !tolerance) return 'blank';
  if (certainty === 'Not Sure' && tolerance === 'Discerning') return 'apathetic';
  if (certainty === 'Certain' && tolerance === 'Opposed') return 'hostile';
  return 'invalid';
}

// Rewrites only fully blank TSV cells into explicit apathetic silence rows.
function applyBlankPolicyToTsv(text) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const trailingNewline = text.endsWith('\n');
  const lines = text.split(/\r?\n/);
  if (trailingNewline) lines.pop();
  const header = lines[0].split('\t');
  const index = new Map(header.map((name, i) => [name, i]));
  const qids = header.filter(name => name.endsWith('_Answer')).map(name => name.slice(0, -'_Answer'.length));
  let converted = 0;
  for (let r = 1; r < lines.length; r++) {
    if (!lines[r]) continue;
    const cells = lines[r].split('\t');
    if (cells.length !== header.length) {
      throw new Error(`TSV row ${r + 1} has ${cells.length} columns, expected ${header.length}`);
    }
    for (const qid of qids) {
      const a = index.get(`${qid}_Answer`);
      const c = index.get(`${qid}_Certainty`);
      const t = index.get(`${qid}_Tolerance`);
      if (cells[a].trim() === '' && cells[c].trim() === '' && cells[t].trim() === '') {
        cells[c] = 'Not Sure';
        cells[t] = 'Discerning';
        converted++;
      }
    }
    lines[r] = cells.join('\t');
  }
  return { text: lines.join(eol) + (trailingNewline ? eol : ''), converted };
}

function fileText(file) {
  return Buffer.isBuffer(file) ? file.toString('utf8') : String(file ?? '');
}

// Mixes the four denomination-data parameters used by builders:
// answer text (+ its matching answer-scoring matrix), certainty, tolerance and
// hidden-dimension weights. Non-answer parameters are only swapped where both
// snapshots have an answer, because a blank/silence cell has no standalone
// certainty or tolerance to transfer. Other cells follow the answer source as
// a coherent unit so that silence/blank states stay valid.
function mixParameterFiles(oldFiles, newFiles, levels) {
  const names = ['answer', 'certainty', 'tolerance', 'hidden'];
  for (const name of names) {
    if (![0, 1].includes(levels?.[name])) throw new Error(`mix level ${name} must be 0 or 1`);
  }
  const parseTsv = text => {
    const clean = text.replace(/^\uFEFF/, '');
    const eol = clean.includes('\r\n') ? '\r\n' : '\n';
    const trailingNewline = clean.endsWith('\n');
    const lines = clean.split(/\r?\n/);
    if (trailingNewline) lines.pop();
    return { eol, trailingNewline, header: lines[0].split('\t'), lines, rows: lines.slice(1) };
  };
  const oldTsv = parseTsv(fileText(oldFiles[DATA_FILES.doctrines]));
  const newTsv = parseTsv(fileText(newFiles[DATA_FILES.doctrines]));
  if (oldTsv.header.length !== newTsv.header.length || oldTsv.header.some((name, i) => name !== newTsv.header[i])) {
    throw new Error('cannot mix denomination TSVs: old and new headers differ');
  }
  const header = newTsv.header;
  const index = new Map(header.map((name, i) => [name, i]));
  const idIndex = index.get('Denomination_ID');
  if (idIndex === undefined) throw new Error('cannot mix denomination TSVs: missing Denomination_ID');
  const qids = header.filter(name => name.endsWith('_Answer')).map(name => name.slice(0, -'_Answer'.length));
  const column = (row, name) => {
    const i = index.get(name);
    return i === undefined ? '' : String(row[i] ?? '').trim();
  };
  const rows = newTsv.rows.map(line => line.split('\t'));
  const originalNewRows = rows.map(cells => cells.slice());
  const oldRows = new Map(oldTsv.rows.map(line => line.split('\t')).map(cells => [cells[idIndex], cells]));
  const stats = { cells: 0, bothAnswered: 0, oneSideAnswered: 0, nonAnswered: 0, bundleCells: 0, answerCellsChanged: 0, certaintyCellsChanged: 0, toleranceCellsChanged: 0 };
  for (let r = 0; r < rows.length; r++) {
    const newRow = rows[r];
    const oldRow = oldRows.get(newRow[idIndex]);
    if (!oldRow) continue;
    for (const qid of qids) {
      stats.cells++;
      const aCol = index.get(`${qid}_Answer`);
      const cCol = index.get(`${qid}_Certainty`);
      const tCol = index.get(`${qid}_Tolerance`);
      if (aCol === undefined || cCol === undefined || tCol === undefined) continue;
      const oldAnswered = column(oldRow, `${qid}_Answer`) !== '';
      const newAnswered = column(newRow, `${qid}_Answer`) !== '';
      if (oldAnswered && newAnswered) {
        stats.bothAnswered++;
        newRow[aCol] = column(levels.answer === 1 ? newRow : oldRow, `${qid}_Answer`);
        newRow[cCol] = column(levels.certainty === 1 ? originalNewRows[r] : oldRow, `${qid}_Certainty`);
        newRow[tCol] = column(levels.tolerance === 1 ? originalNewRows[r] : oldRow, `${qid}_Tolerance`);
      } else {
        if (oldAnswered || newAnswered) stats.oneSideAnswered++;
        else stats.nonAnswered++;
        stats.bundleCells++;
        const chosenRow = levels.answer === 1 ? newRow : oldRow;
        newRow[aCol] = column(chosenRow, `${qid}_Answer`);
        newRow[cCol] = column(chosenRow, `${qid}_Certainty`);
        newRow[tCol] = column(chosenRow, `${qid}_Tolerance`);
      }
      const before = originalNewRows[r];
      if (column(newRow, `${qid}_Answer`) !== column(before, `${qid}_Answer`)) stats.answerCellsChanged++;
      if (column(newRow, `${qid}_Certainty`) !== column(before, `${qid}_Certainty`)) stats.certaintyCellsChanged++;
      if (column(newRow, `${qid}_Tolerance`) !== column(before, `${qid}_Tolerance`)) stats.toleranceCellsChanged++;
    }
  }
  const files = { ...newFiles };
  files[DATA_FILES.doctrines] = Buffer.from([header.join('\t'), ...rows.map(cells => cells.join('\t'))].join(newTsv.eol) + (newTsv.trailingNewline ? newTsv.eol : ''), 'utf8');
  files[DATA_FILES.scoring] = levels.answer === 1 ? newFiles[DATA_FILES.scoring] : oldFiles[DATA_FILES.scoring];
  files[DATA_FILES.hidden] = levels.hidden === 1 ? newFiles[DATA_FILES.hidden] : oldFiles[DATA_FILES.hidden];
  return { files, stats };
}

function computeRawStats(snapshot, mode) {
  const qids = qidsForMode(snapshot, mode);
  const stats = {
    denominations: new Set(snapshot.rows.map(denomId)).size,
    questions: qids.length,
    cells: 0,
    answers: 0,
    fullBlanks: 0,
    apatheticSilences: 0,
    hostileSilences: 0,
    invalidLabeledBlanks: 0,
    answersMissingCertainty: 0,
    answersMissingTolerance: 0,
  };
  for (const row of snapshot.rows) {
    for (const qid of qids) {
      stats.cells++;
      const category = cellCategory(row, qid);
      if (category === 'answer') {
        stats.answers++;
        if (!String(row[`${qid}_Certainty`] ?? '').trim()) stats.answersMissingCertainty++;
        if (!String(row[`${qid}_Tolerance`] ?? '').trim()) stats.answersMissingTolerance++;
      } else if (category === 'blank') stats.fullBlanks++;
      else if (category === 'apathetic') stats.apatheticSilences++;
      else if (category === 'hostile') stats.hostileSilences++;
      else stats.invalidLabeledBlanks++;
    }
  }
  const hiddenByQid = new Map(snapshot.hidden.map(row => [row.Question_ID, row]));
  let nonzeroWeights = 0, totalWeight = 0, hiddenCells = 0;
  for (const qid of qids) {
    const row = hiddenByQid.get(qid);
    if (!row) continue;
    for (const dim of DIM_COLUMNS) {
      const value = Number(row[dim]) || 0;
      hiddenCells++;
      if (value > 0) nonzeroWeights++;
      totalWeight += value;
    }
  }
  stats.hidden = { cells: hiddenCells, nonzeroWeights, totalWeight: round(totalWeight, 4) };
  const qidSet = new Set(qids);
  const scoringRows = snapshot.scoring.filter(row => qidSet.has(row.Question_ID));
  stats.scoring = { rows: scoringRows.length, questions: new Set(scoringRows.map(row => row.Question_ID)).size };
  return stats;
}

module.exports = {
  DATA_FILES, MODE_COLUMNS, DIM_COLUMNS, SCORING_META,
  readSnapshotData, snapshotFromFiles, qidsForMode, cellCategory, applyBlankPolicyToTsv,
  mixParameterFiles, computeRawStats, denomId,
};
