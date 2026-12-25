'use strict';
const {
  DIM_COLUMNS, SCORING_META, cellCategory, computeRawStats, denomId, qidsForMode,
} = require('./data-eval-core.js');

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


module.exports = { diffSnapshots, compareAnswerIds };
