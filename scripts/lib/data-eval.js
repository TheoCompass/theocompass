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
// Answer_ID is the stable identity; answer text is reviewed/rewritten independently.
function scoringKey(row) {
  return String(row.Answer_ID ?? `${row.Question_ID}\u0000${String(row.Answer ?? '').trim()}`);
}
function hiddenValue(row, dim) { return Number(row?.[dim]) || 0; }
function diffSnapshots(oldSnapshot, newSnapshot, mode) {
  const oldStats = computeRawStats(oldSnapshot, mode);
  const newStats = computeRawStats(newSnapshot, mode);
  const qids = qidsForMode(oldSnapshot, mode);
  const oldRows = new Map(oldSnapshot.rows.map(row => [denomId(row), row]));
  const newRows = new Map(newSnapshot.rows.map(row => [denomId(row), row]));
  const diff = {
    cellsCompared: 0, changedCells: 0, changedAnswer: 0, changedCertainty: 0, changedTolerance: 0,
    transitions: {}, hiddenChangedCells: 0, hiddenQuestionsChanged: 0,
    scoringAddedRows: 0, scoringRemovedRows: 0, scoringCommonRows: 0, scoringAxisChangedCells: 0,
    scoringTextChangedCells: 0, scoringAnswerTextChanged: 0, scoringDescriptionChanged: 0, scoringLabelChanged: 0,
  };
  for (const [id, oldRow] of oldRows) {
    const newRow = newRows.get(id);
    if (!newRow) continue;
    for (const qid of qids) {
      diff.cellsCompared++;
      const oldCategory = cellCategory(oldRow, qid);
      const newCategory = cellCategory(newRow, qid);
      if (oldCategory !== newCategory) {
        const key = `${oldCategory}->${newCategory}`;
        diff.transitions[key] = (diff.transitions[key] || 0) + 1;
      }
      const a = [`${qid}_Answer`, 'answer'], c = [`${qid}_Certainty`, 'certainty'], t = [`${qid}_Tolerance`, 'tolerance'];
      let any = false;
      for (const [field, name] of [a, c, t]) {
        if (String(oldRow[field] ?? '').trim() !== String(newRow[field] ?? '').trim()) {
          diff[`changed${name[0].toUpperCase()}${name.slice(1)}`]++;
          any = true;
        }
      }
      if (any) diff.changedCells++;
    }
  }
  const oldHidden = new Map(oldSnapshot.hidden.map(row => [row.Question_ID, row]));
  const newHidden = new Map(newSnapshot.hidden.map(row => [row.Question_ID, row]));
  for (const qid of qids) {
    if (!oldHidden.has(qid) || !newHidden.has(qid)) continue;
    let changed = false;
    for (const dim of DIM_COLUMNS) {
      if (hiddenValue(oldHidden.get(qid), dim) !== hiddenValue(newHidden.get(qid), dim)) {
        diff.hiddenChangedCells++;
        changed = true;
      }
    }
    if (changed) diff.hiddenQuestionsChanged++;
  }
  const qidSet = new Set(qids);
  const oldScoring = new Map(oldSnapshot.scoring.filter(row => qidSet.has(row.Question_ID)).map(row => [scoringKey(row), row]));
  const newScoring = new Map(newSnapshot.scoring.filter(row => qidSet.has(row.Question_ID)).map(row => [scoringKey(row), row]));
  const axisColumns = Object.keys(oldSnapshot.scoring[0] || newSnapshot.scoring[0] || {}).filter(key => !SCORING_META.includes(key));
  for (const [key, oldRow] of oldScoring) {
    const newRow = newScoring.get(key);
    if (!newRow) { diff.scoringRemovedRows++; continue; }
    diff.scoringCommonRows++;
    for (const column of axisColumns) {
      if (String(oldRow[column] ?? '').trim() !== String(newRow[column] ?? '').trim()) diff.scoringAxisChangedCells++;
    }
    for (const [column, field] of [['Answer', 'scoringAnswerTextChanged'], ['Full_Description', 'scoringDescriptionChanged'], ['Theological_Label', 'scoringLabelChanged']]) {
      if (String(oldRow[column] ?? '').trim() !== String(newRow[column] ?? '').trim()) {
        diff[field]++;
        diff.scoringTextChangedCells++;
      }
    }
  }
  for (const key of newScoring.keys()) if (!oldScoring.has(key)) diff.scoringAddedRows++;
  return { old: oldStats, new: newStats, diff };
}

// Compare both the answer catalogue (by Answer_ID) and the answers actually
// selected by denominations. The exporter stores answer text, so selections are
// matched with the same longest-first substring rule as build_precomputed.js.
function compareAnswerIds(oldSnapshot, newSnapshot, mode) {
  const qids = qidsForMode(newSnapshot, mode);
  const qidSet = new Set(qids);
  const oldRows = new Map(oldSnapshot.rows.map(row => [denomId(row), row]));
  const newRows = new Map(newSnapshot.rows.map(row => [denomId(row), row]));
  const indexFor = snapshot => {
    const index = new Map();
    for (const row of snapshot.scoring) {
      if (!qidSet.has(row.Question_ID)) continue;
      const answer = String(row.Answer ?? '').trim();
      if (!answer) continue;
      if (!index.has(row.Question_ID)) index.set(row.Question_ID, new Map());
      index.get(row.Question_ID).set(answer, scoringKey(row));
    }
    return index;
  };
  const oldIndex = indexFor(oldSnapshot), newIndex = indexFor(newSnapshot);
  const match = (answer, qid, index) => {
    const text = String(answer ?? '').trim();
    if (!text) return { ids: [], unmatched: false };
    const options = index.get(qid);
    if (!options) return { ids: [], unmatched: true };
    let remaining = text;
    const ids = new Set();
    for (const option of [...options.keys()].sort((a, b) => b.length - a.length)) {
      if (remaining.includes(option)) {
        ids.add(options.get(option));
        remaining = remaining.replace(option, '');
      }
    }
    return { ids: [...ids].sort(), unmatched: ids.size === 0 };
  };

  const catalog = {
    rowsOld: 0, rowsNew: 0, commonRows: 0, addedIds: [], removedIds: [], addedDetails: [], removedDetails: [],
    changedRows: { answerText: 0, description: 0, label: 0 },
    axisChangedRows: 0, axisChangedCells: 0, axisCellsCompared: 0,
    byQuestion: Object.fromEntries(qids.map(qid => [qid, {
      commonRows: 0, addedRows: 0, removedRows: 0,
      changedRows: { answerText: 0, description: 0, label: 0 }, axisChangedCells: 0,
    }])),
  };
  const oldScoring = new Map(oldSnapshot.scoring.filter(row => qidSet.has(row.Question_ID)).map(row => [scoringKey(row), row]));
  const newScoring = new Map(newSnapshot.scoring.filter(row => qidSet.has(row.Question_ID)).map(row => [scoringKey(row), row]));
  const axisColumns = Object.keys(oldSnapshot.scoring[0] || newSnapshot.scoring[0] || {}).filter(key => !SCORING_META.includes(key));
  catalog.rowsOld = oldScoring.size;
  catalog.rowsNew = newScoring.size;
  for (const [key, oldRow] of oldScoring) {
    const newRow = newScoring.get(key);
    if (!newRow) {
      catalog.removedIds.push(key);
      catalog.removedDetails.push({ id: key, questionId: oldRow.Question_ID, answer: oldRow.Answer });
      if (catalog.byQuestion[oldRow.Question_ID]) catalog.byQuestion[oldRow.Question_ID].removedRows++;
      continue;
    }
    catalog.commonRows++;
    const bucket = catalog.byQuestion[newRow.Question_ID] || (catalog.byQuestion[newRow.Question_ID] = {
      commonRows: 0, addedRows: 0, removedRows: 0,
      changedRows: { answerText: 0, description: 0, label: 0 }, axisChangedCells: 0,
    });
    bucket.commonRows++;
    for (const [column, field] of [['Answer', 'answerText'], ['Full_Description', 'description'], ['Theological_Label', 'label']]) {
      if (String(oldRow[column] ?? '').trim() !== String(newRow[column] ?? '').trim()) {
        catalog.changedRows[field]++;
        bucket.changedRows[field]++;
      }
    }
    let axisChanged = false;
    for (const column of axisColumns) {
      catalog.axisCellsCompared++;
      if (String(oldRow[column] ?? '').trim() !== String(newRow[column] ?? '').trim()) {
        catalog.axisChangedCells++;
        bucket.axisChangedCells++;
        axisChanged = true;
      }
    }
    if (axisChanged) catalog.axisChangedRows++;
  }
  for (const [key, newRow] of newScoring) {
    if (oldScoring.has(key)) continue;
    catalog.addedIds.push(key);
    catalog.addedDetails.push({ id: key, questionId: newRow.Question_ID, answer: newRow.Answer });
    if (catalog.byQuestion[newRow.Question_ID]) catalog.byQuestion[newRow.Question_ID].addedRows++;
  }

  const selected = {
    cellsCompared: 0, same: 0, changed: 0, oldEmpty: 0, newEmpty: 0, unmatchedOld: 0, unmatchedNew: 0,
    idAdditions: 0, idRemovals: 0, cellsWithAdded: 0, cellsWithRemoved: 0,
    transitions: {},
    byQuestion: Object.fromEntries(qids.map(qid => [qid, { changed: 0, idAdditions: 0, idRemovals: 0 }])),
  };
  for (const [id, oldRow] of oldRows) {
    const newRow = newRows.get(id);
    if (!newRow) continue;
    for (const qid of qids) {
      selected.cellsCompared++;
      const oldAnswer = String(oldRow[`${qid}_Answer`] ?? '').trim();
      const newAnswer = String(newRow[`${qid}_Answer`] ?? '').trim();
      const oldMatch = match(oldAnswer, qid, oldIndex);
      const newMatch = match(newAnswer, qid, newIndex);
      if (!oldAnswer) selected.oldEmpty++;
      if (!newAnswer) selected.newEmpty++;
      if (oldAnswer && oldMatch.unmatched) selected.unmatchedOld++;
      if (newAnswer && newMatch.unmatched) selected.unmatchedNew++;
      const oldSet = new Set(oldMatch.ids), newSet = new Set(newMatch.ids);
      const added = [...newSet].filter(x => !oldSet.has(x));
      const removed = [...oldSet].filter(x => !newSet.has(x));
      if (added.length || removed.length) {
        const transition = `${[...oldSet].sort().join('+') || '(none)'} → ${[...newSet].sort().join('+') || '(none)'}`;
        selected.transitions[transition] = (selected.transitions[transition] || 0) + 1;
        selected.changed++;
        selected.idAdditions += added.length;
        selected.idRemovals += removed.length;
        if (added.length) selected.cellsWithAdded++;
        if (removed.length) selected.cellsWithRemoved++;
        const bucket = selected.byQuestion[qid];
        bucket.changed++;
        bucket.idAdditions += added.length;
        bucket.idRemovals += removed.length;
      } else selected.same++;
    }
  }
  return { qids, catalog, selected };
}

function factorCombinations(factors) {
  const total = 2 ** factors.length;
  const out = [];
  for (let mask = 0; mask < total; mask++) {
    const levels = factors.map((_, i) => (mask >> i) & 1);
    out.push({ code: levels.join(''), levels });
  }
  return out;
}

// For a 2x2 design: first factor is bit 0 ("10" = first-only), second is bit
// 1 ("01" = second-only). All effects are in the metric's own units.
function twoFactorEffects(values) {
  const baseline = values['00'], firstOnly = values['10'], secondOnly = values['01'], both = values['11'];
  if (![baseline, firstOnly, secondOnly, both].every(v => typeof v === 'number' && Number.isFinite(v))) return null;
  return {
    baseline, firstOnly, secondOnly, both,
    firstAlone: firstOnly - baseline,
    secondAlone: secondOnly - baseline,
    bothDelta: both - baseline,
    interaction: both - firstOnly - secondOnly + baseline,
    firstAtSecondCandidate: both - secondOnly,
    secondAtFirstCandidate: both - firstOnly,
    firstMainEffect: ((firstOnly - baseline) + (both - secondOnly)) / 2,
    secondMainEffect: ((secondOnly - baseline) + (both - firstOnly)) / 2,
  };
}

// N-way factorial effect summary for a balanced full grid. Each factor's main
// effect averages level 1 minus level 0 over all contexts of the other factors.
// baselineAlone/candidateUndo are the effect at the all-baseline and
// all-candidate corners; pairwise interaction is averaged over all other
// factors' contexts.
function multiFactorEffects(factorKeys, values) {
  const k = factorKeys.length;
  const total = 2 ** k;
  const codes = Object.keys(values).filter(code => /^[01]+$/.test(code) && code.length === k && Number.isFinite(values[code]));
  if (codes.length !== total) return null;
  const baselineCode = '0'.repeat(k), candidateCode = '1'.repeat(k);
  const flip = (code, i) => `${code.slice(0, i)}${code[i] === '1' ? '0' : '1'}${code.slice(i + 1)}`;
  const factors = factorKeys.map((key, i) => {
    const one = codes.filter(code => code[i] === '1');
    const zero = codes.filter(code => code[i] === '0');
    const level1Mean = mean(one.map(code => values[code]));
    const level0Mean = mean(zero.map(code => values[code]));
    return {
      key, level0Mean, level1Mean, mainEffect: level1Mean - level0Mean,
      baselineAlone: values[flip(baselineCode, i)] - values[baselineCode],
      candidateUndo: values[candidateCode] - values[flip(candidateCode, i)],
    };
  });
  const interactions = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const slices = codes.filter(code => code[i] === '0' && code[j] === '0');
      const effect = mean(slices.map(code => {
        const both = `${code.slice(0, i)}1${code.slice(i + 1, j)}1${code.slice(j + 1)}`;
        const onlyI = flip(code, i), onlyJ = flip(code, j);
        return values[both] - values[onlyI] - values[onlyJ] + values[code];
      }));
      interactions.push({ pair: [factorKeys[i], factorKeys[j]], effect });
    }
  }
  interactions.sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
  return {
    baseline: values[baselineCode], candidate: values[candidateCode],
    totalDelta: values[candidateCode] - values[baselineCode],
    factors, interactions,
  };
}

function parseMatrixCsv(filePath) {
  const rows = parse(fs.readFileSync(filePath, 'utf8'), { skip_empty_lines: true, relax_column_count: false });
  const ids = rows[0].slice(1);
  if (rows.length - 1 !== ids.length) throw new Error(`matrix ${filePath}: expected ${ids.length} rows, got ${rows.length - 1}`);
  const values = rows.slice(1).map((row, i) => {
    if (row[0] !== ids[i]) throw new Error(`matrix ${filePath}: row ${i + 1} is ${row[0]}, expected ${ids[i]}`);
    return row.slice(1).map(Number);
  });
  return { ids, values };
}
function round(value, digits = 4) {
  if (!Number.isFinite(value)) return null;
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}
function mean(values) { return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null; }
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function quantile(sorted, p) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
function sd(values) {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - m) ** 2, 0) / values.length);
}
function pearson(a, b) {
  if (a.length !== b.length || a.length < 2) return null;
  const ma = mean(a), mb = mean(b);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : null;
}
function summarizeValues(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const m = mean(values);
  return {
    n: values.length, mean: m, median: median(values), sd: sd(values),
    min: sorted[0] ?? null, max: sorted.at(-1) ?? null,
    p05: quantile(sorted, 0.05), p95: quantile(sorted, 0.95),
    below50: values.filter(v => v < 50).length,
    above75: values.filter(v => v > 75).length,
    above90: values.filter(v => v > 90).length,
  };
}
function matrixSummary(matrix, top = 8) {
  const values = [];
  for (let i = 0; i < matrix.ids.length; i++) for (let j = i + 1; j < matrix.ids.length; j++) values.push(matrix.values[i][j]);
  const summary = summarizeValues(values);
  const rounded = {};
  for (const [key, value] of Object.entries(summary)) rounded[key] = key === 'n' || /^below|^above/.test(key) ? value : round(value, 4);
  return rounded;
}
function compareMatrices(oldMatrix, newMatrix, top = 8) {
  const newIndex = new Map(newMatrix.ids.map((id, i) => [id, i]));
  const oldIndex = new Map(oldMatrix.ids.map((id, i) => [id, i]));
  const ids = oldMatrix.ids.filter(id => newIndex.has(id));
  const oldValues = [], newValues = [], same = [], up = [], down = [];
  const deltaByDenom = new Map(ids.map(id => [id, { sum: 0, count: 0, oldSum: 0, newSum: 0 }]));
  let belowOldToNew = 0, belowNewToOld = 0;
  for (let x = 0; x < ids.length; x++) {
    for (let y = x + 1; y < ids.length; y++) {
      const a = ids[x], b = ids[y];
      const oldValue = oldMatrix.values[oldIndex.get(a)][oldIndex.get(b)];
      const newValue = newMatrix.values[newIndex.get(a)][newIndex.get(b)];
      oldValues.push(oldValue);
      newValues.push(newValue);
      const delta = newValue - oldValue;
      if (delta > 0) up.push({ a, b, old: round(oldValue, 3), new: round(newValue, 3), delta: round(delta, 3) });
      else if (delta < 0) down.push({ a, b, old: round(oldValue, 3), new: round(newValue, 3), delta: round(delta, 3) });
      for (const pair of [[a, b], [b, a]]) {
        const entry = deltaByDenom.get(pair[0]);
        entry.sum += delta; entry.count++; entry.oldSum += oldValue; entry.newSum += newValue;
      }
      if (oldValue < 50 && newValue >= 50) belowOldToNew++;
      if (oldValue >= 50 && newValue < 50) belowNewToOld++;
    }
  }
  const deltas = newValues.map((v, i) => v - oldValues[i]);
  const dsummary = summarizeValues(deltas);
  const commonOld = { ids, values: ids.map(id => ids.map(other => oldMatrix.values[oldIndex.get(id)][oldIndex.get(other)])) };
  const commonNew = { ids, values: ids.map(id => ids.map(other => newMatrix.values[newIndex.get(id)][newIndex.get(other)])) };
  const oldCommonSummary = matrixSummary(commonOld, top), newCommonSummary = matrixSummary(commonNew, top);
  const byDenom = [...deltaByDenom.entries()].map(([id, entry]) => ({
    id, oldMean: round(entry.oldSum / entry.count, 3), newMean: round(entry.newSum / entry.count, 3),
    delta: round(entry.sum / entry.count, 3),
  }));
  const rank = map => [...map].sort((a, b) => b.mean - a.mean).map((item, i) => [item.id, i + 1]);
  const oldRank = new Map(rank(byDenom.map(d => ({ id: d.id, mean: d.oldMean }))));
  const newRank = new Map(rank(byDenom.map(d => ({ id: d.id, mean: d.newMean }))));
  for (const row of byDenom) { row.rankOld = oldRank.get(row.id); row.rankNew = newRank.get(row.id); row.rankDelta = row.rankOld - row.rankNew; }
  byDenom.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return {
    idsCompared: ids.length, pairCount: oldValues.length,
    old: oldCommonSummary, new: newCommonSummary,
    delta: {
      mean: dsummary.mean, median: dsummary.median, sd: dsummary.sd, min: dsummary.min, max: dsummary.max,
      p05: dsummary.p05, p95: dsummary.p95,
      up: up.length, down: down.length, same: oldValues.length - up.length - down.length,
    },
    pearson: round(pearson(oldValues, newValues), 4),
    below50: { old: oldCommonSummary.below50, new: newCommonSummary.below50 },
    above75: { old: oldCommonSummary.above75, new: newCommonSummary.above75 },
    above90: { old: oldCommonSummary.above90, new: newCommonSummary.above90 },
    crossesBelow50: { oldToNew: belowOldToNew, newToOld: belowNewToOld },
    movers: {
      up: up.sort((a, b) => b.delta - a.delta).slice(0, top),
      down: down.sort((a, b) => a.delta - b.delta).slice(0, top),
    },
    byDenom,
  };
}
function compareQuestionMeans(oldMeans, newMeans, mode, top = 8) {
  const a = oldMeans?.[mode] || {}, b = newMeans?.[mode] || {};
  const rows = [];
  for (const qid of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const oldValue = a[qid], newValue = b[qid];
    if (typeof oldValue !== 'number' || typeof newValue !== 'number') continue;
    rows.push({ qid, old: round(oldValue, 3), new: round(newValue, 3), delta: round(newValue - oldValue, 3) });
  }
  rows.sort((x, y) => y.delta - x.delta);
  return {
    count: rows.length,
    mostIncreased: rows.slice(0, top),
    mostDecreased: rows.slice(-top).reverse(),
    all: rows,
  };
}

function extractProfileMaps(profiles, mode, qids = null) {
  const out = { certainty: {}, tolerance: {}, dims: {}, family: {}, answered: {} };
  for (const profile of Object.values(profiles.denominations || {})) {
    const id = profile.denomination?.id;
    const data = profile.modes?.[mode];
    if (!id || !data) continue;
    if (typeof data.certaintyScore === 'number') out.certainty[id] = data.certaintyScore;
    if (typeof data.toleranceScore === 'number') out.tolerance[id] = data.toleranceScore;
    for (const [dim, value] of Object.entries(data.dimCoords || {})) {
      if (typeof value === 'number') { (out.dims[dim] ||= {})[id] = value; }
    }
    out.family[id] = profile.denomination?.family || null;
    const perQuestion = profile.perQuestion || {};
    out.answered[id] = (qids || Object.keys(perQuestion)).filter(qid => perQuestion[qid]?.answered === true).length;
  }
  return out;
}
function compareScalarMaps(oldMap, newMap) {
  const ids = Object.keys(oldMap).filter(id => typeof newMap[id] === 'number' && typeof oldMap[id] === 'number');
  const oldValues = ids.map(id => oldMap[id]), newValues = ids.map(id => newMap[id]);
  const deltas = newValues.map((v, i) => v - oldValues[i]);
  return {
    n: ids.length, oldMean: round(mean(oldValues), 3), newMean: round(mean(newValues), 3),
    oldSum: round(oldValues.reduce((a, b) => a + b, 0), 3), newSum: round(newValues.reduce((a, b) => a + b, 0), 3),
    sumDelta: round(deltas.reduce((a, b) => a + b, 0), 3),
    meanDelta: round(mean(deltas), 3), meanAbsDelta: round(mean(deltas.map(Math.abs)), 3),
    medianAbsDelta: round(median(deltas.map(Math.abs)), 3), pearson: round(pearson(oldValues, newValues), 4),
    maxAbsDelta: round(Math.max(0, ...deltas.map(Math.abs)), 3),
  };
}
function compareProfiles(oldProfiles, newProfiles, mode, qids = null) {
  const a = extractProfileMaps(oldProfiles, mode, qids), b = extractProfileMaps(newProfiles, mode, qids);
  const dims = [...new Set([...Object.keys(a.dims), ...Object.keys(b.dims)])].map(dim => ({
    dim, ...compareScalarMaps(a.dims[dim] || {}, b.dims[dim] || {}),
  })).sort((x, y) => Math.abs(y.meanDelta) - Math.abs(x.meanDelta));
  return {
    certainty: compareScalarMaps(a.certainty, b.certainty),
    tolerance: compareScalarMaps(a.tolerance, b.tolerance),
    answered: compareScalarMaps(a.answered, b.answered),
    dims,
    family: b.family,
  };
}
function familyMetrics(matrix, familyById, topK = 5) {
  const index = new Map(matrix.ids.map((id, i) => [id, i]));
  const labeled = matrix.ids.filter(id => familyById[id] && familyById[id] !== 'Unknown');
  let sameTop1 = 0, top5Same = 0, top5Total = 0;
  const nearest = {};
  for (const id of labeled) {
    const i = index.get(id);
    const neighbors = matrix.ids
      .map((other, j) => ({ id: other, similarity: matrix.values[i][j] }))
      .filter(item => item.id !== id)
      .sort((a, b) => b.similarity - a.similarity || a.id.localeCompare(b.id));
    nearest[id] = neighbors[0]?.id || null;
    if (familyById[neighbors[0]?.id] === familyById[id]) sameTop1++;
    for (const neighbor of neighbors.slice(0, topK)) {
      top5Total++;
      if (familyById[neighbor.id] === familyById[id]) top5Same++;
    }
  }
  let withinSum = 0, withinCount = 0, betweenSum = 0, betweenCount = 0;
  for (let i = 0; i < matrix.ids.length; i++) {
    for (let j = i + 1; j < matrix.ids.length; j++) {
      const a = matrix.ids[i], b = matrix.ids[j];
      if (!familyById[a] || !familyById[b] || familyById[a] === 'Unknown' || familyById[b] === 'Unknown') continue;
      if (familyById[a] === familyById[b]) { withinSum += matrix.values[i][j]; withinCount++; }
      else { betweenSum += matrix.values[i][j]; betweenCount++; }
    }
  }
  const within = withinCount ? withinSum / withinCount : null;
  const between = betweenCount ? betweenSum / betweenCount : null;
  return {
    labeledDenominations: labeled.length,
    top1SameFamilyRate: labeled.length ? sameTop1 / labeled.length : null,
    top5SameFamilyShare: top5Total ? top5Same / top5Total : null,
    withinFamilyMean: within, betweenFamilyMean: between, gap: within != null && between != null ? within - between : null,
    nearest,
  };
}

module.exports = {
  DATA_FILES, MODE_COLUMNS, DIM_COLUMNS,
  readSnapshotData, snapshotFromFiles, qidsForMode, cellCategory, applyBlankPolicyToTsv,
  mixParameterFiles, computeRawStats, diffSnapshots, compareAnswerIds, factorCombinations, twoFactorEffects, multiFactorEffects,
  parseMatrixCsv, matrixSummary, compareMatrices,
  compareQuestionMeans, extractProfileMaps, compareProfiles, familyMetrics,
  summarizeValues, mean, pearson, round,
};
