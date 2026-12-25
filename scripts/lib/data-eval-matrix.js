'use strict';
const fs = require('fs');
const { parse } = require('csv-parse/sync');
const {
  round, mean, median, quantile, sd, pearson, summarizeValues,
} = require('./data-eval-util.js');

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


module.exports = {
  parseMatrixCsv, round, mean, median, quantile, sd, pearson, summarizeValues,
  matrixSummary, compareMatrices, compareQuestionMeans, extractProfileMaps, compareScalarMaps, compareProfiles, familyMetrics,
};
