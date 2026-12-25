#!/usr/bin/env node
/**
 * Standalone calibration & parameter-sensitivity diagnostic for the
 * TheoCompass percentage alignment model.
 *
 * Read-only with respect to application data and the production scoring code:
 * it re-implements the live user-vs-denomination engine in
 * theocompass-api/src/calculate-engine.ts (nested split drag and 2-dp rounding,
 * parameterised around its shipped constants), then exercises it with synthetic
 * certainty/tolerance values and local parameter sweeps. The committed offline
 * precomputed matrices are reported separately as a drift check because
 * scripts/build_precomputed.js flattens split drag and rounds to 3 dp.
 *
 * Usage:
 *   node scripts/calibrate_scoring.mjs [--mode deep|standard|quick]
 *                                     [--out docs/audits/scoring-calibration-audit.md]
 *                                     [--no-write] [--json]
 *
 * Options:
 *   --mode      question sequence used for the benchmarks (default: deep, 125 Q)
 *   --out       Markdown report path (default: docs/audits/scoring-calibration-audit.md)
 *   --no-write  do not touch the report file; print the summary only
 *   --json      print the complete machine-readable metrics to stdout
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { toleranceImportance } from '../shared/rules/axis-scores.js';
import { SCORE_CALIBRATION_EXPONENT, calibrateMatchPercentage } from '../shared/rules/match-calibration.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const { buildTheoDataFromCSVs } = require('./lib/precomputed-data.js');

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const out = { mode: 'deep', write: true, json: false, outPath: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--mode') out.mode = argv[++i];
    else if (arg === '--out') { out.outPath = argv[++i]; out.write = true; }
    else if (arg === '--no-write') out.write = false;
    else if (arg === '--json') out.json = true;
    else if (arg === '--help' || arg === '-h') { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0] + '*/'); process.exit(0); }
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!['quick', 'standard', 'deep'].includes(out.mode)) throw new Error(`Invalid --mode: ${out.mode}`);
  if (!out.outPath) out.outPath = path.join('docs', 'audits', 'scoring-calibration-audit.md');
  return out;
}

// ---------------------------------------------------------------------------
// Live API scoring formula, parameterised around its shipped constants.
//
// At DEFAULT_PARAMS the outputs reproduce theocompass-api/src/calculate-engine.ts
// (see the reference fixtures asserted at startup). Every tunable below is a
// local, one-at-a-time multiplier on an existing term; no new term is added.
// ---------------------------------------------------------------------------
export const DEFAULT_PARAMS = Object.freeze({
  // base weight = (priority / 10) ^ priorityExponent
  priorityExponent: 3,
  // c_amp = 1 + certaintyWeight * ((C_A + C_B) / 6)
  // importance certainty factor = 1 + certaintyWeight * (C / 3)
  certaintyWeight: 1,
  // t_amp = (0.5 + toleranceCurve * (((4 - T_A) + (4 - T_B)) * 2.5 / 8))
  //         + toleranceCurve * (|T_A - T_B| / 8)
  // importance tolerance factor = 1 + toleranceCurve * (toleranceImportance(T) - 1)
  toleranceCurve: 1,
  // schism drag F is multiplied by schismDrag in best - (best - mean) * F
  schismDrag: 1,
  // Silence machinery (neutral distance 50, hostile rejection penalty 10,
  // posture weights 0.20 / 0.75) is multiplied by silenceFactor.
  silenceFactor: 1,
});

const PARAM_META = [
  { key: 'certaintyWeight', label: 'Certainty weight', baseline: 1 },
  { key: 'toleranceCurve', label: 'Tolerance curve', baseline: 1 },
  { key: 'schismDrag', label: 'Schism Drag penalty', baseline: 1 },
  { key: 'silenceFactor', label: 'Silence factor', baseline: 1 },
  { key: 'priorityExponent', label: 'Priority multiplier (exponent)', baseline: 3 },
];

// Internal posture codes: 1 affirmed, 2 apathetic silence, 3 hostile silence.
export const AFFIRMED = 1;
export const APATHETIC = 2;
export const HOSTILE = 3;

const SILENCE_DISTANCE = 50;
const HOSTILE_REJECT = 10;
const APATHETIC_POSTURE = 0.20;
const HOSTILE_POSTURE = 0.75;
const NEUTRAL_AXIS = 50;

// Live API rounds the overall percentage with Number((sum / weight).toFixed(2)).
const r2 = (value) => Number(value.toFixed(2));

function postureFactor(posture, P) {
  if (posture === AFFIRMED) return 1;
  return P.silenceFactor * (posture === HOSTILE ? HOSTILE_POSTURE : APATHETIC_POSTURE);
}

export function importance(entry, P) {
  const tolBase = toleranceImportance(entry.T);
  const tolFactor = P.toleranceCurve === 1 ? tolBase : 1 + P.toleranceCurve * (tolBase - 1);
  const certFactor = 1 + P.certaintyWeight * (entry.C / 3);
  return postureFactor(entry.posture, P) * tolFactor * certFactor;
}

function getSilenceCase(pa, pb) {
  const aAff = pa === AFFIRMED;
  const bAff = pb === AFFIRMED;
  if (aAff && bAff) return 0;
  if (!aAff && !bAff) return 3;
  const silentPosture = aAff ? pb : pa;
  return silentPosture === HOSTILE ? 2 : 1;
}

/** One dimension's similarity, before the priority/length-of-list weights. */
export function dimSim(zA, zB, ea, eb, silenceCase, impA, impB, P) {
  let d;
  let rejectPenalty = 0;
  if (silenceCase === 3) d = 0;
  else if (silenceCase === 1 || silenceCase === 2) d = SILENCE_DISTANCE * P.silenceFactor;
  else d = Math.abs(zA - zB);
  if (silenceCase === 2) {
    rejectPenalty = HOSTILE_REJECT * P.silenceFactor * ((impA + impB) / 2);
  }
  const cAmp = 1 + P.certaintyWeight * ((ea.C + eb.C) / 6);
  const tolA = (((4 - ea.T) + (4 - eb.T)) * 2.5) / 8;
  const tolB = Math.abs(ea.T - eb.T) / 8;
  const tAmp = (0.5 + P.toleranceCurve * tolA) + P.toleranceCurve * tolB;
  const dPost = 5 * (Math.abs(ea.C - eb.C) + Math.abs(ea.T - eb.T));
  const totalDist = d * cAmp * tAmp + dPost + rejectPenalty;
  const ceiling = Math.max(d * 6 + 35, 215);
  return Math.max(0, Math.min(100, (1 - totalDist / ceiling) * 100));
}

export function subScore(qm, ea, eb, vecA, vecB, P, baseWeight) {
  let weighted = 0;
  let weightSum = 0;
  for (let k = 0; k < qm.dims.length; k++) {
    // calculate-engine.ts falls back to NEUTRAL_AXIS_VALUE (50) for missing
    // axis scores instead of dropping the dimension.
    const za = Number.isFinite(vecA[k]) ? vecA[k] : NEUTRAL_AXIS;
    const zb = Number.isFinite(vecB[k]) ? vecB[k] : NEUTRAL_AXIS;
    const dimW = (qm.dims[k].weight / 100) * baseWeight;
    const sim = dimSim(za, zb, ea, eb, 0, 0, 0, P);
    weighted += sim * dimW;
    weightSum += dimW;
  }
  return weightSum > 0 ? weighted / weightSum : null;
}

/**
 * Clone of split-scores.ts applySplitDrag: best − (best − mean) × clamp(f, 0, 1).
 * The API applies it once inside each user selection and again outside across
 * the user's selections, so the order of operations is deliberately nested.
 */
export function drag(values, factor) {
  if (values.length === 0) return null;
  let best = -Infinity;
  let sum = 0;
  for (const value of values) {
    if (value > best) best = value;
    sum += value;
  }
  const mean = sum / values.length;
  const f = Number.isFinite(factor) ? Math.min(1, Math.max(0, factor)) : 0;
  return best - (best - mean) * f;
}

/**
 * Live API question similarity for user entry A vs stored denomination entry B.
 * For each user selection, score every stored split of B, drag within B's
 * splits by F_B, then drag across the user's selections by F_A.
 */
export function questionSim(qm, ea, eb, impA, impB, baseWeight, P) {
  if (qm.dims.length === 0) return null;
  const silenceCase = getSilenceCase(ea.posture, eb.posture);
  if (silenceCase !== 0) {
    // Every relevant dimension yields the same similarity in silence, and all
    // stored splits produce identical sub-scores, so nested drag is a no-op.
    return dimSim(NEUTRAL_AXIS, NEUTRAL_AXIS, ea, eb, silenceCase, impA, impB, P);
  }
  const listA = ea.vectors.length > 0 ? ea.vectors : [null];
  const listB = eb.vectors.length > 0 ? eb.vectors : [null];
  const F_A = listA.length > 1 ? ((4 - ea.T) / 4) * (ea.C / 3) : 0;
  const F_B = listB.length > 1 ? ((4 - eb.T) / 4) * (eb.C / 3) : 0;
  const fA = Math.max(0, Math.min(1, F_A * P.schismDrag));
  const fB = Math.max(0, Math.min(1, F_B * P.schismDrag));
  const selectionScores = [];
  for (const va of listA) {
    const subScores = [];
    for (const vb of listB) {
      const score = (va === null || vb === null) ? null : subScore(qm, ea, eb, va, vb, P, baseWeight);
      if (score !== null) subScores.push(score);
    }
    const combinedB = drag(subScores, fB);
    if (combinedB !== null) selectionScores.push(combinedB);
  }
  const combined = drag(selectionScores, fA);
  return combined === null ? null : combined;
}

// ---------------------------------------------------------------------------
// Data loading & profile construction
// ---------------------------------------------------------------------------
export function loadData() {
  const dataDir = process.env.THEOCOMPASS_DATA_DIR || path.join(ROOT, 'data');
  const origLog = console.log;
  console.log = () => {}; // buildTheoDataFromCSVs logs progress; keep reports clean
  try {
    return buildTheoDataFromCSVs(dataDir);
  } finally {
    console.log = origLog;
  }
}

export function buildQuestionModel(theoData, mode) {
  const qids = theoData.quizSequences[mode];
  if (!Array.isArray(qids) || qids.length === 0) throw new Error(`No question sequence for mode ${mode}`);
  const byId = new Map(theoData.questions.map((q) => [q.Question_ID, q]));
  return qids.map((qid) => {
    const q = byId.get(qid);
    if (!q) throw new Error(`Question ${qid} missing from QUESTION_MASTER`);
    const dims = Object.entries(theoData.hiddenDimensions[qid] || {})
      .filter(([, weight]) => Number(weight) > 0)
      .map(([dim, weight]) => ({ dim, weight: Number(weight) }));
    const answerMap = new Map();
    for (const [answerText, scores] of Object.entries(theoData.answerKey[qid] || {})) {
      const vec = new Float64Array(dims.length);
      let k = 0;
      for (const { dim } of dims) {
        const value = scores[dim];
        vec[k++] = value === null || value === undefined || Number.isNaN(Number(value))
          ? NEUTRAL_AXIS
          : Number(value);
      }
      answerMap.set(answerText, vec);
    }
    return {
      qid,
      priority: Number(q.Priority_Score ?? 5),
      dims,
      answerMap,
    };
  });
}

/**
 * Build user/denomination entries for every denomination for one regime.
 * `regimePercent` is null for each tradition's native C/T or 20/50/90 to feed
 * that own profile through the engine at that slider position. Silence states
 * keep their production-forced C/T and posture; the slider override applies to
 * affirmed answers only.
 */
export function buildProfiles(theoData, questions, regimePercent) {
  const fixedC = regimePercent === null ? null : (3 * regimePercent) / 100;
  const fixedT = regimePercent === null ? null : (4 * regimePercent) / 100;
  return theoData.denominations.map((denomination) => questions.map((qm) => {
    const doc = denomination.doctrines?.[qm.qid];
    const affirmed = doc && Array.isArray(doc.answers) && doc.answers.length > 0;
    if (!affirmed) {
      const posture = doc?.posture === 'hostile' ? HOSTILE : APATHETIC;
      return {
        posture,
        C: doc?.C ?? 0,
        T: doc?.T ?? 2,
        vectors: [],
      };
    }
    const vectors = doc.answers.map((answerText) => {
      const vec = qm.answerMap.get(answerText);
      return vec || new Float64Array(qm.dims.length).fill(NEUTRAL_AXIS);
    });
    return {
      posture: AFFIRMED,
      C: fixedC ?? doc.C ?? 0,
      T: fixedT ?? doc.T ?? 2,
      vectors,
    };
  }));
}

// ---------------------------------------------------------------------------
// Matrix scoring
// ---------------------------------------------------------------------------
/**
 * Score every synthetic user (rows) against every stored denomination (columns).
 * The live API is role-dependent (nested split drag is asymmetric), so the full
 * ordered matrix is always evaluated.
 */
export function scoreMatrix(
  userProfiles,
  dbProfiles,
  questions,
  P,
  { calibrated = true, rounded = true } = {}
) {
  const N = userProfiles.length;
  const M = dbProfiles.length;
  const Q = questions.length;
  const baseWeights = questions.map((qm) => Math.pow((qm.priority ?? 5) / 10, P.priorityExponent));
  const impsA = userProfiles.map((prof) => Float64Array.from(prof, (e) => importance(e, P)));
  const impsB = dbProfiles === userProfiles ? impsA : dbProfiles.map((prof) => Float64Array.from(prof, (e) => importance(e, P)));
  const out = Array.from({ length: N }, () => new Float64Array(M).fill(NaN));
  for (let i = 0; i < N; i++) {
    const profA = userProfiles[i];
    const impA = impsA[i];
    for (let j = 0; j < M; j++) {
      const profB = dbProfiles[j];
      const impB = impsB[j];
      let weightedSum = 0;
      let totalWeight = 0;
      for (let q = 0; q < Q; q++) {
        const sim = questionSim(questions[q], profA[q], profB[q], impA[q], impB[q], baseWeights[q], P);
        if (sim === null) continue;
        const effWeight = baseWeights[q] * ((impA[q] + impB[q]) / 2);
        weightedSum += sim * effWeight;
        totalWeight += effWeight;
      }
      const raw = totalWeight > 0 ? weightedSum / totalWeight : NaN;
      const score =
        totalWeight > 0
          ? rounded
            ? r2(calibrated ? calibrateMatchPercentage(raw) : raw)
            : calibrated
              ? calibrateMatchPercentage(raw)
              : raw
          : NaN;
      out[i][j] = score;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Statistics & ranking helpers
// ---------------------------------------------------------------------------
export function stableOrder(row) {
  return Array.from({ length: row.length }, (_, i) => i).sort((a, b) => {
    const av = Number.isNaN(row[a]) ? -Infinity : row[a];
    const bv = Number.isNaN(row[b]) ? -Infinity : row[b];
    return bv - av || a - b;
  });
}

export function stableRankOfSelf(row, selfIndex) {
  const self = row[selfIndex];
  if (Number.isNaN(self)) return row.length + 1;
  let rank = 1;
  for (let j = 0; j < row.length; j++) {
    if (j === selfIndex) continue;
    const s = row[j];
    if (s > self || (s === self && j < selfIndex)) rank++;
  }
  return rank;
}

export function quantile(sorted, p) {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function distribution(values) {
  const sorted = Float64Array.from(values).sort();
  const n = sorted.length;
  let sum = 0;
  for (const v of sorted) sum += v;
  const mean = sum / n;
  let sq = 0;
  for (const v of sorted) sq += (v - mean) * (v - mean);
  const std = Math.sqrt(sq / n);
  return {
    n,
    min: sorted[0],
    p10: quantile(sorted, 0.10),
    median: quantile(sorted, 0.50),
    mean,
    p90: quantile(sorted, 0.90),
    max: sorted[n - 1],
    std,
    q1: quantile(sorted, 0.25),
    q3: quantile(sorted, 0.75),
  };
}

export function rankAverage(values) {
  const n = values.length;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => values[a] - values[b] || a - b);
  const ranks = new Float64Array(n);
  let i = 0;
  while (i < n) {
    let j = i + 1;
    while (j < n && values[order[j]] === values[order[i]]) j++;
    const avgRank = (i + j - 1) / 2 + 1; // average of 1-based ranks i+1 .. j
    for (let k = i; k < j; k++) ranks[order[k]] = avgRank;
    i = j;
  }
  return ranks;
}

export function spearman(a, b) {
  const n = a.length;
  if (n === 0 || b.length !== n) return NaN;
  const ra = rankAverage(a);
  const rb = rankAverage(b);
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i++) { meanA += ra[i]; meanB += rb[i]; }
  meanA /= n;
  meanB /= n;
  let cov = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < n; i++) {
    const da = ra[i] - meanA;
    const db = rb[i] - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
  }
  return cov / Math.sqrt(varA * varB);
}

function flatten(matrix) {
  const out = new Float64Array(matrix.length * matrix.length);
  let k = 0;
  for (let i = 0; i < matrix.length; i++) {
    for (let j = 0; j < matrix[i].length; j++) out[k++] = matrix[i][j];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Drift check against the committed offline precomputed matrices
// ---------------------------------------------------------------------------
function readPrecomputedMatrix(filePath) {
  const lines = fs.readFileSync(filePath, 'utf8').trim().split(/\r?\n/);
  const header = lines[0].split(',').slice(1);
  const rows = new Map();
  for (let r = 1; r < lines.length; r++) {
    const cols = lines[r].split(',');
    const rowId = cols[0];
    rows.set(rowId, cols.slice(1).map(Number));
  }
  return { header, rows };
}

function compareWithPrecomputed(matrices, modes, theoData) {
  const byId = new Map(theoData.denominations.map((d, i) => [d.Denomination_ID, i]));
  const results = [];
  for (const mode of modes) {
    const file = path.join(ROOT, 'precomputed', `pairwise_overall_${mode}.csv`);
    if (!fs.existsSync(file)) continue;
    const pre = readPrecomputedMatrix(file);
    const ours = matrices[mode];
    let maxAbsDiff = 0;
    let sumAbsDiff = 0;
    let mismatchedCells = 0;
    let over01 = 0;
    let over1 = 0;
    let over5 = 0;
    let compared = 0;
    let missingRows = 0;
    const diffs = [];
    for (const [rowId, rowVals] of pre.rows) {
      const ri = byId.get(rowId);
      if (ri === undefined) { missingRows++; continue; }
      for (let c = 0; c < pre.header.length; c++) {
        const ci = byId.get(pre.header[c]);
        if (ci === undefined) continue;
        compared++;
        const diff = Math.abs(ours[ri][ci] - rowVals[c]);
        diffs.push(diff);
        sumAbsDiff += diff;
        if (diff > maxAbsDiff) maxAbsDiff = diff;
        if (!(diff <= 5e-4)) mismatchedCells++;
        if (diff > 0.01) over01++;
        if (diff > 0.1) over1++;
        if (diff > 0.5) over5++;
      }
    }
    const dStats = distribution(diffs);
    results.push({
      mode,
      file: `precomputed/pairwise_overall_${mode}.csv`,
      compared,
      mismatchedCells,
      maxAbsDiff,
      meanAbsDiff: sumAbsDiff / Math.max(1, compared),
      medianAbsDiff: dStats.median,
      p90AbsDiff: dStats.p90,
      over01,
      over1,
      over5,
      missingRows,
    });
  }
  return results;
}

// Scores captured from the live TypeScript engine
// (theocompass-api/src/calculate-engine.ts scoreDenominations) on deep mode,
// using the same raw CSV doctrine answers and precomputed DB profiles.
// They anchor this standalone JS clone to the API's nested split drag and 2-dp
// rounding, independent of the offline precomputed pairwise CSVs.
const API_REFERENCE_FIXTURES = [
  { user: 'DENOM_001', expected: { DENOM_001: 99.98, DENOM_002: 88.66, DENOM_038: 66.99, DENOM_040: 67.84, DENOM_126: 76.94, DENOM_217: 82.48 } },
  { user: 'DENOM_002', expected: { DENOM_001: 88.66, DENOM_002: 99.91, DENOM_038: 63.41, DENOM_040: 64.31, DENOM_126: 72.61, DENOM_217: 84.58 } },
  { user: 'DENOM_038', expected: { DENOM_001: 66.99, DENOM_002: 63.41, DENOM_038: 99.53, DENOM_040: 98.70, DENOM_126: 88.10, DENOM_217: 68.54 } },
  { user: 'DENOM_040', expected: { DENOM_001: 67.84, DENOM_002: 64.31, DENOM_038: 98.70, DENOM_040: 99.50, DENOM_126: 89.19, DENOM_217: 69.71 } },
  { user: 'DENOM_126', expected: { DENOM_001: 76.94, DENOM_002: 72.78, DENOM_038: 87.94, DENOM_040: 89.02, DENOM_126: 97.76, DENOM_217: 76.80 } },
  { user: 'DENOM_217', expected: { DENOM_001: 82.48, DENOM_002: 84.57, DENOM_038: 68.53, DENOM_040: 69.71, DENOM_126: 76.60, DENOM_217: 97.49 } },
];

function validateApiFixtures(theoData, questions, profiles, matrix) {
  const byId = new Map(theoData.denominations.map((d, i) => [d.Denomination_ID, i]));
  const mismatches = [];
  let compared = 0;
  let maxAbsDiff = 0;
  for (const fixture of API_REFERENCE_FIXTURES) {
    const ui = byId.get(fixture.user);
    if (ui === undefined) continue;
    for (const [candidateId, expected] of Object.entries(fixture.expected)) {
      const ci = byId.get(candidateId);
      if (ci === undefined) continue;
      compared++;
      const actual = matrix[ui][ci];
      const diff = Math.abs(actual - expected);
      if (diff > maxAbsDiff) maxAbsDiff = diff;
      if (diff > 1e-9) mismatches.push({ user: fixture.user, candidate: candidateId, expected, actual });
    }
  }
  return { compared, maxAbsDiff, mismatches };
}

// ---------------------------------------------------------------------------
// Benchmark 1 — self-play identity recovery
// ---------------------------------------------------------------------------
function selfPlayBenchmark(theoData, questions, nativeProfiles, nativeMatrix, P) {
  const denoms = theoData.denominations;
  const N = denoms.length;
  const regimes = [
    { key: 'native', label: 'Native (source C/T)', percent: null, c: null, t: null },
    { key: 'low', label: 'Low (20%)', percent: 20, c: 0.6, t: 0.8 },
    { key: 'medium', label: 'Medium (50%)', percent: 50, c: 1.5, t: 2.0 },
    { key: 'high', label: 'High (90%)', percent: 90, c: 2.7, t: 3.6 },
  ];
  const out = [];
  for (const regime of regimes) {
    const userProfiles = regime.percent === null
      ? nativeProfiles
      : buildProfiles(theoData, questions, regime.percent);
    const matrix = regime.percent === null
      ? nativeMatrix
      : scoreMatrix(userProfiles, nativeProfiles, questions, P);
    let rankOne = 0;
    let top5SameIncludingSelf = 0;
    let top5SameExcludingSelf = 0;
    let top5SlotsExcludingSelf = 0;
    const margins = [];
    const selfScores = [];
    const selfRanks = [];
    const failures = [];
    const top1Set = new Set();
    for (let i = 0; i < N; i++) {
      const row = matrix[i];
      const selfScore = row[i];
      selfScores.push(selfScore);
      const selfRank = stableRankOfSelf(row, i);
      selfRanks.push(selfRank);
      const order = stableOrder(row);
      const top1 = order[0];
      top1Set.add(top1);
      const margin = row[order[0]] - row[order[1]];
      margins.push(margin);
      if (top1 === i) rankOne++;
      else failures.push({ id: denoms[i].Denomination_ID, rank: selfRank, top1: denoms[top1].Denomination_ID });
      const family = denoms[i].Denomination_Family;
      for (let k = 0; k < Math.min(5, order.length); k++) {
        const candidate = order[k];
        if (denoms[candidate].Denomination_Family === family) {
          top5SameIncludingSelf++;
          if (candidate !== i) top5SameExcludingSelf++;
        }
        if (candidate !== i) top5SlotsExcludingSelf++;
      }
    }
    const mStats = distribution(margins);
    const ssStats = distribution(selfScores);
    out.push({
      ...regime,
      n: N,
      rankOne,
      rankOnePct: (100 * rankOne) / N,
      selfRanks,
      minSelfRank: Math.min(...selfRanks),
      maxSelfRank: Math.max(...selfRanks),
      failures,
      distinctTop1: top1Set.size,
      marginMin: mStats.min,
      marginMedian: mStats.median,
      marginMean: mStats.mean,
      marginMax: mStats.max,
      selfScoreMin: ssStats.min,
      selfScoreMedian: ssStats.median,
      selfScoreMax: ssStats.max,
      top5SameFamilyInclSelf: (100 * top5SameIncludingSelf) / (N * 5),
      top5SameFamilyExclSelf: top5SameIncludingSelf === top5SameExcludingSelf && top5SlotsExcludingSelf === 0
        ? 0 : (100 * top5SameExcludingSelf) / Math.max(1, top5SlotsExcludingSelf),
      top5SlotsExcludingSelf,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Benchmark 2 — leave-one-question-out jackknife
// ---------------------------------------------------------------------------
function looBenchmark(userProfiles, dbProfiles, questions, P, theoData) {
  const N = userProfiles.length;
  const M = dbProfiles.length;
  const Q = questions.length;
  const baseWeights = questions.map((qm) => Math.pow((qm.priority ?? 5) / 10, P.priorityExponent));
  const impsU = userProfiles.map((prof) => Float64Array.from(prof, (e) => importance(e, P)));
  const impsD = dbProfiles === userProfiles ? impsU : dbProfiles.map((prof) => Float64Array.from(prof, (e) => importance(e, P)));
  const sumAbs = new Float64Array(Q);
  const sumSigned = new Float64Array(Q);
  const sumAbsByDenom = new Float64Array(N); // sanity: all profiles should contribute
  const maxAbs = new Float64Array(Q);
  const maxAbsProfile = new Int32Array(Q).fill(-1);
  let checksumBaselineRank = 0;
  let rankedProfiles = 0;
  let questionUsed = new Uint32Array(Q);

  for (let i = 0; i < N; i++) {
    const contrib = new Float64Array(M * Q);
    const weights = new Float64Array(M * Q);
    const totalNum = new Float64Array(M);
    const totalDen = new Float64Array(M);
    const baseScores = new Float64Array(M);
    for (let j = 0; j < M; j++) {
      let num = 0;
      let den = 0;
      for (let q = 0; q < Q; q++) {
        const sim = questionSim(questions[q], userProfiles[i][q], dbProfiles[j][q], impsU[i][q], impsD[j][q], baseWeights[q], P);
        if (sim === null) continue;
        const w = baseWeights[q] * ((impsU[i][q] + impsD[j][q]) / 2);
        const c = sim * w;
        contrib[j * Q + q] = c;
        weights[j * Q + q] = w;
        num += c;
        den += w;
      }
      totalNum[j] = num;
      totalDen[j] = den;
      baseScores[j] = den > 0 ? r2(num / den) : NaN;
    }
    const baseSelfScore = baseScores[i];
    let baseRank = 1;
    if (!Number.isNaN(baseSelfScore)) {
      for (let j = 0; j < M; j++) {
        if (j === i) continue;
        if (baseScores[j] > baseSelfScore || (baseScores[j] === baseSelfScore && j < i)) baseRank++;
      }
    } else baseRank = M + 1;
    checksumBaselineRank += baseRank;
    rankedProfiles++;
    for (let q = 0; q < Q; q++) {
      let selfDropScore = NaN;
      {
        const d = totalDen[i] - weights[i * Q + q];
        selfDropScore = d > 0 ? r2((totalNum[i] - contrib[i * Q + q]) / d) : NaN;
      }
      let dropRank = 1;
      if (!Number.isNaN(selfDropScore)) {
        for (let j = 0; j < M; j++) {
          if (j === i) continue;
          const d = totalDen[j] - weights[j * Q + q];
          const s = d > 0 ? r2((totalNum[j] - contrib[j * Q + q]) / d) : NaN;
          if (s > selfDropScore || (s === selfDropScore && j < i)) dropRank++;
        }
      } else dropRank = M + 1;
      const shift = dropRank - baseRank;
      if (Math.abs(shift) > 0) questionUsed[q]++;
      sumAbs[q] += Math.abs(shift);
      sumSigned[q] += shift;
      sumAbsByDenom[i] += Math.abs(shift);
      if (Math.abs(shift) > maxAbs[q]) {
        maxAbs[q] = Math.abs(shift);
        maxAbsProfile[q] = i;
      }
    }
  }
  const perQuestion = questions.map((qm, q) => ({
    qid: qm.qid,
    meanAbsShift: sumAbs[q] / N,
    meanSignedShift: sumSigned[q] / N,
    maxAbsShift: maxAbs[q],
    maxShiftProfile: maxAbsProfile[q] >= 0 ? theoData.denominations[maxAbsProfile[q]].Denomination_ID : null,
    profilesMoved: questionUsed[q],
  }));
  const flagged = perQuestion
    .filter((x) => x.meanAbsShift > 3)
    .sort((a, b) => b.meanAbsShift - a.meanAbsShift);
  const top = [...perQuestion].sort((a, b) => b.meanAbsShift - a.meanAbsShift).slice(0, 8);
  return {
    nProfiles: N,
    nQuestions: Q,
    baselineRankChecksum: checksumBaselineRank,
    maxSingleProfileShift: Math.max(...maxAbs),
    questionsMovedCount: perQuestion.filter((x) => x.maxAbsShift > 0).length,
    flagged,
    top,
    perQuestion,
  };
}

// ---------------------------------------------------------------------------
// Benchmark 3 — hyperparameter sweep
// ---------------------------------------------------------------------------
function sweepBenchmark(nativeProfiles, questions, theoData, baselineMatrix, P) {
  const baselineFlat = flatten(baselineMatrix);
  const baseStats = distribution(baselineFlat);
  const deltas = [-0.20, -0.10, 0.10, 0.20];
  const rows = [];
  for (const meta of PARAM_META) {
    const levels = [];
    let selfTop1Worst = nativeProfiles.length;
    let selfTop1Detail = null;
    for (const delta of deltas) {
      const value = meta.baseline * (1 + delta);
      const perturbed = { ...P, [meta.key]: value };
      const matrix = scoreMatrix(nativeProfiles, nativeProfiles, questions, perturbed);
      const flat = flatten(matrix);
      const rho = spearman(baselineFlat, flat);
      let sumAbsDiff = 0;
      let maxAbsDiff = 0;
      for (let i = 0; i < flat.length; i++) {
        const diff = Math.abs(flat[i] - baselineFlat[i]);
        sumAbsDiff += diff;
        if (diff > maxAbsDiff) maxAbsDiff = diff;
      }
      let top1 = 0;
      for (let i = 0; i < nativeProfiles.length; i++) {
        if (stableRankOfSelf(matrix[i], i) === 1) top1++;
      }
      if (top1 < selfTop1Worst) {
        selfTop1Worst = top1;
        selfTop1Detail = { delta, top1 };
      }
      levels.push({
        delta,
        value,
        spearman: rho,
        meanAbsDiff: sumAbsDiff / flat.length,
        maxAbsDiff,
        selfTop1: top1,
        distribution: distribution(flat),
      });
    }
    const meanLeverage = levels.reduce((acc, l) => acc + Math.abs(1 - l.spearman), 0) / levels.length;
    const maxLeverage = Math.max(...levels.map((l) => Math.abs(1 - l.spearman)));
    const worstRho = Math.min(...levels.map((l) => l.spearman));
    rows.push({
      key: meta.key,
      label: meta.label,
      baselineValue: meta.baseline,
      levels,
      rankLeverage: meanLeverage,
      maxRankLeverage: maxLeverage,
      worstSpearman: worstRho,
      meanAbsDelta: levels.reduce((acc, l) => acc + l.meanAbsDiff, 0) / levels.length,
      maxAbsDelta: Math.max(...levels.map((l) => l.maxAbsDiff)),
      selfTop1Worst,
      selfTop1Detail,
    });
  }
  rows.sort((a, b) => b.rankLeverage - a.rankLeverage || b.maxRankLeverage - a.maxRankLeverage);
  return { baseline: baseStats, rows, deltas };
}

// ---------------------------------------------------------------------------
// Benchmark 4 — distribution & dynamic range
// ---------------------------------------------------------------------------
function distributionBenchmark(nativeMatrix, N) {
  const all = [];
  const offDiagonal = [];
  let asymmetricPairs = 0;
  let maxAsymmetry = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const v = nativeMatrix[i][j];
      if (Number.isNaN(v)) continue;
      all.push(v);
      if (i !== j) offDiagonal.push(v);
      if (i < j) {
        const reverse = nativeMatrix[j][i];
        const d = Number.isNaN(reverse) ? Infinity : Math.abs(v - reverse);
        if (d > 1e-9) asymmetricPairs++;
        if (d > maxAsymmetry) maxAsymmetry = d;
      }
    }
  }
  const allStats = distribution(all);
  const offStats = distribution(offDiagonal);
  const sorted = Float64Array.from(all).sort();
  const bins = [];
  for (let lo = 0; lo < 100; lo += 10) {
    const hi = lo + 10;
    let count = 0;
    for (const v of sorted) {
      if (v >= lo && (v < hi || (hi === 100 && v <= 100))) count++;
    }
    bins.push({ lo, hi, count, pct: (100 * count) / sorted.length });
  }
  let in65to82 = 0;
  let below50 = 0;
  let atLeast90 = 0;
  let atLeast80 = 0;
  let below60 = 0;
  for (const v of sorted) {
    if (v >= 65 && v <= 82) in65to82++;
    if (v < 50) below50++;
    if (v >= 90) atLeast90++;
    if (v >= 80) atLeast80++;
    if (v < 60) below60++;
  }
  const uniqueScores = new Set(sorted).size;
  return {
    all: allStats,
    offDiagonal: offStats,
    bins,
    checks: {
      in65to82Pct: (100 * in65to82) / sorted.length,
      below50Pct: (100 * below50) / sorted.length,
      below60Pct: (100 * below60) / sorted.length,
      atLeast80Pct: (100 * atLeast80) / sorted.length,
      atLeast90Pct: (100 * atLeast90) / sorted.length,
      uniqueScores,
      iqr: allStats.q3 - allStats.q1,
      asymmetricPairs,
      maxAsymmetry,
    },
  };
}

// ---------------------------------------------------------------------------
// Report rendering
// ---------------------------------------------------------------------------
const fmt = (v, digits = 2) => (Number.isFinite(v) ? v.toFixed(digits) : 'n/a');
const fmtPct = (v, digits = 1) => (Number.isFinite(v) ? `${v.toFixed(digits)}%` : 'n/a');
const fmtSigned = (v, digits = 2) => (Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(digits)}` : 'n/a');
const rhoFmt = (v) => (Number.isFinite(v) ? v.toFixed(5) : 'n/a');
const sciFmt = (v) => (Number.isFinite(v) ? v.toExponential(2) : 'n/a');

function regimeLabel(r) {
  if (r.key === 'native') return 'Native (source C/T)';
  return `${r.label}: C = ${r.c.toFixed(1)}, T = ${r.t.toFixed(1)}`;
}

function renderReport({ generatedAt, gitBranch, dataVersion, mode, questionCount, denomCount, precomputedDrift, apiFixtures, selfPlay, loo, sweep, dist, sourceInfo }) {
  const lines = [];
  const p = (...xs) => lines.push(...xs);

  p('# Scoring Calibration & Parameter-Sensitivity Audit');
  p('');
  p(`Generated: ${generatedAt} (Europe/Paris)  `);
  p(`Repository: \`TheoCompass\` — branch \`${gitBranch}\`  `);
  p(`Data version: \`${dataVersion}\`  `);
  p(`Benchmark sequence: \`${mode}\` (${questionCount} questions, ${denomCount} denominations)  `);
  p(`Script: \`scripts/calibrate_scoring.mjs\`  `);
  p('');
  p(`> Scope: standalone diagnostic. No production scoring file and no data file is modified by the script. The engine is a parameterised clone of the live user-vs-denomination API path (\`theocompass-api/src/calculate-engine.ts\` / \`split-scores.ts\`), including its nested split drag, final-output power calibration (\`calibrateMatchPercentage\`, \`SCORE_CALIBRATION_EXPONENT = ${SCORE_CALIBRATION_EXPONENT}\` in \`shared/rules/match-calibration.js\`), and 2-decimal rounding. It is anchored to the live API's raw engine with embedded reference fixtures and compared, as a separate drift check, with the offline precomputed matrices. All reported values are calibrated percentages on the 0–100 scale unless explicitly marked raw; margins and differences are percentage points (pp). Quick is the production-ready quiz mode; deep is included as an extended diagnostic sequence.`);
  p('');
  p('## Verdict at a glance');
  p('');
  p('| # | Benchmark | Primary result | Status |');
  p('|---|---|---|---|');
  const worstSelf = selfPlay.reduce((a, r) => (r.rankOne < a.rankOne ? r : a), selfPlay[0]);
  const nativeSelf = selfPlay.find((r) => r.key === 'native') || selfPlay[0];
  const forcedSelf = selfPlay.filter((r) => r.key !== 'native');
  p(`| 1 | Self-play identity recovery | Native **${nativeSelf.rankOne}/${denomCount}**; forced sliders: ${forcedSelf.map((r) => `${r.label} **${r.rankOne}/${denomCount}**`).join(', ')} | ${selfPlay.every((r) => r.rankOne === denomCount) ? 'PASS — 230/230 in every regime' : `ATTENTION — native PASS, fixed-C/T regimes fail ${denomCount - Math.min(...forcedSelf.map((r) => r.rankOne))}–${denomCount - Math.max(...forcedSelf.map((r) => r.rankOne))} profiles; see §1`} |`);
  const worstLoo = loo.reduce((a, r) => (r.flagged.length > a.flagged.length || (r.flagged.length === a.flagged.length && Math.max(...r.top.map((x) => x.meanAbsShift)) > Math.max(...a.top.map((x) => x.meanAbsShift))) ? r : a), loo[0]);
  const worstLooMax = Math.max(...loo.flatMap((r) => r.top.map((x) => x.meanAbsShift)));
  p(`| 2 | LOO jackknife stability | Worst single question mean \\|Δrank\\| = **${fmt(worstLooMax)}** positions (${worstLoo.regimeLabel}); > 3 positions: **${loo.reduce((acc, r) => acc + r.flagged.length, 0)}** question-regime combinations | ${loo.every((r) => r.flagged.length === 0) ? 'PASS — no question exceeds 3 positions' : 'ATTENTION — see §2'} |`);
  p(`| 3 | Hyperparameter sensitivity | Highest rank leverage: **${sweep.rows[0].label}** (mean \\|1 − ρ\\| = ${sciFmt(sweep.rows[0].rankLeverage)}, worst ρ = ${rhoFmt(sweep.rows[0].worstSpearman)}) | See leverage table |`);
  const minAll = dist.all.min;
  const maxAll = dist.all.max;
  const tightBand = dist.checks.in65to82Pct;
  p(`| 4 | Score distribution | Range **${fmt(minAll)}–${fmt(maxAll)}**; p10–p90 **${fmt(dist.all.p10)}–${fmt(dist.all.p90)}**; median **${fmt(dist.all.median)}**; SD **${fmt(dist.all.std)}** | ${dist.checks.below50Pct > 0 && dist.checks.atLeast90Pct > 0 && tightBand < 70 ? 'PASS — uses a broad range' : 'REVIEW — narrow/sparse range; see §4'} |`);
  p('');
  p('## Method & engine alignment');
  p('');
  p('The script loads the same CSVs as the build via `scripts/lib/precomputed-data.js` and builds the same 230 profiles (affirmed → answer vectors; silence → posture with its stored C/T). The similarity physics is unchanged; the multi-answer rule follows the live API rather than the offline export:');
  p('');
  p('```text');
  p('d_dim      = |z_A − z_B| (affirmed/affirmed); 50 (one/both silent); 0 (both silent, case 3)');
  p('c_amp      = 1 + certaintyWeight × (C_A + C_B) / 6');
  p('t_amp      = 0.5 + toleranceCurve × [(((4−T_A)+(4−T_B))×2.5/8) + |T_A−T_B|/8]');
  p('d_post     = 5 × (|C_A−C_B| + |T_A−T_B|)');
  p('reject     = 10 × silenceFactor × meanSideImportance   (hostile silence case only)');
  p('totalDist  = d_dim × c_amp × t_amp + d_post + reject');
  p('ceiling    = max(d_dim × 6 + 35, 215)');
  p('dimSim     = clamp(0…100, 100 × (1 − totalDist / ceiling))');
  p('importance = postureFactor × toleranceFactor × certaintyFactor');
  p('questionWeight = (priority/10)^priorityExponent × (importance_user + importance_tradition)/2');
  p('F_side     = ((4−T)/4) × (C/3) when that side selected >1 answer, else 0');
  p('perSelection_s = drag_k(dim-weighted dimSim)   [k over tradition\'s stored splits; drag by F_B × schismDrag]');
  p('questionSim = drag_s(perSelection_s)           [drag across user selections by F_A × schismDrag]');
  p('drag(xs, f) = best − (best − mean) × clamp(f, 0, 1)');
  p('raw overall = Σ(questionSim_q × questionWeight_q) / Σ questionWeight_q   (full precision)');
  p(`displayed matchPercentage = round2(calibrateMatchPercentage(raw overall))`);
  p(`calibrateMatchPercentage(s) = 100 × (clamp(s, 0, 100) / 100)^${SCORE_CALIBRATION_EXPONENT}`);
  p('```');
  p('');
  p(`At default parameters (\`${JSON.stringify(DEFAULT_PARAMS)}\`), ${apiFixtures.compared} raw scores captured from the live TypeScript engine before output calibration match exactly (max |Δ| = ${apiFixtures.maxAbsDiff.toFixed(4)} pp; ${apiFixtures.mismatches.length} mismatches); \`calibrateMatchPercentage\` is then applied to those final outputs. Because the live API applies drag per user selection, the offline \`build_precomputed.js\` matrices differ slightly; both paths now use the same calibration helper. This is expected drift, not a parity failure:`);
  p('');
  p('| Sequence | Cells compared | Median abs Δ (pp) | Mean abs Δ | p90 abs Δ | Max abs Δ | Cells > 0.1 pp | Cells > 0.5 pp |');
  p('|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const row of precomputedDrift) {
    p(`| ${row.mode} | ${row.compared.toLocaleString('en-US')} | ${row.medianAbsDiff.toFixed(3)} | ${row.meanAbsDiff.toFixed(4)} | ${row.p90AbsDiff.toFixed(3)} | ${row.maxAbsDiff.toFixed(3)} | ${row.over1.toLocaleString('en-US')} (${fmtPct((100 * row.over1) / row.compared)}) | ${row.over5.toLocaleString('en-US')} (${fmtPct((100 * row.over5) / row.compared)}) |`);
  }
  p('');
  p('The drift is two effects: 3-dp vs 2-dp rounding produces the 0.003 pp median, and the API\'s per-selection nested drag (versus the offline builder\'s single drag by `max(F_A, F_B)`) produces the small tail up to ~1 pp. Benchmarks below use the live API semantics.');
  p('');
  p('Parameter mapping (all perturbations are one-at-a-time multipliers around the shipped value; `priorityExponent` scales the exponent, because a uniform multiplier on every question weight cancels out of the weighted average):');
  p('');
  p('- **Certainty weight** — multiplies every certainty term: the pair amplifier `c_amp` and the per-side certainty factor `1 + C/3` in `importance`.');
  p('- **Tolerance curve** — multiplies the tolerance contributions in `t_amp` and the non-constant part of `toleranceImportance(T)` (`1 + k·(tol(T) − 1)`).');
  p('- **Schism Drag penalty** — multiplies `F_A` and `F_B` before the API clamps the drag factor to `[0, 1]`; it therefore affects both nested drag stages.');
  p('- **Silence factor** — scales the silence mechanics together: neutral distance `50`, hostile rejection penalty `10`, and the apathetic/hostile posture weights `0.20` / `0.75`.');
  p('- **Priority multiplier (exponent)** — scales the exponent in `(priority/10)^p`.');
  p('');
  p('## 1. Self-play identity recovery');
  p('');
  p('Each denomination\'s own answer payload is fed as the live API\'s user (including nested multi-answer drag) at its native C/T and at the three slider positions; the database keeps each denomination\'s native C/T. Low/medium/high map to 20/50/90% of the sliders: C = 0.6/1.5/2.7 (range 0–3) and T = 0.8/2.0/3.6 (range 0–4). Silence states keep their production-forced posture. Ranks use descending 2-dp score with database source order as the deterministic tie-break (matching the API\'s stable sort). The margin is #1 score minus #2 score. A multi-answer profile need not score exactly 100% against itself because its own selections are dragged toward that question\'s mean; self-rank #1 is the identity test.');
  p('');
  p('| Regime | Rank #1 for self | Distinct top-1 | Margin #1−#2 (min / median / mean, pp) | Self score (min / median, %) | Top-5 same family (incl self) | Top-5 same family (excl self) |');
  p('|---|---:|---:|---|---|---:|---:|');
  for (const r of selfPlay) {
    p(`| ${regimeLabel(r)} | **${r.rankOne}/${r.n}** (${fmt(r.rankOnePct, 1)}%) | ${r.distinctTop1}/${r.n} | ${fmt(r.marginMin)} / ${fmt(r.marginMedian)} / ${fmt(r.marginMean)} | ${fmt(r.selfScoreMin)} / ${fmt(r.selfScoreMedian)} | ${fmtPct(r.top5SameFamilyInclSelf)} | ${fmtPct(r.top5SameFamilyExclSelf)} |`);
  }
  p('');
  const allRankOne = selfPlay.every((r) => r.rankOne === r.n);
  if (allRankOne) {
    p(`- Identity recovery is **${denomCount}/${denomCount} at every slider position**; no self-profile falls out of rank #1 even when its stated certainty/tolerance no longer matches the stored profile.`);
  } else {
    p(`- **Native identity recovery is ${nativeSelf.rankOne}/${denomCount}** (all self-rank #1). Forced-slider identity recovery is **not** 100%: low **${forcedSelf.find((r) => r.key === 'low').rankOne}/${denomCount}**, medium **${forcedSelf.find((r) => r.key === 'medium').rankOne}/${denomCount}**, high **${forcedSelf.find((r) => r.key === 'high').rankOne}/${denomCount}**. The benchmark therefore falsifies the claim that identity stays rank #1 when the user's stated C/T moves away from the stored profile.`);
    for (const r of forcedSelf) {
      const top1Counts = new Map();
      for (const f of r.failures) top1Counts.set(f.top1, (top1Counts.get(f.top1) || 0) + 1);
      const competitors = [...top1Counts.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => `\`${id}\`×${n}`).join(', ');
      p(`- ${r.label} failures (${r.failures.length}): ${r.failures.map((f) => `\`${f.id}\`→#${f.rank}`).join(', ')}. Top-1 taken by: ${competitors}.`);
    }
  }
  p(`- Self-score behaviour: native range **${fmt(nativeSelf.selfScoreMin)}–${fmt(nativeSelf.selfScoreMax)}%** (median ${fmt(nativeSelf.selfScoreMedian)}%); forced sliders **${fmt(Math.min(...forcedSelf.map((r) => r.selfScoreMin)))}–${fmt(Math.max(...forcedSelf.map((r) => r.selfScoreMax)))}%**. Native self-scores are not all 100% because the API\'s split drag pulls multi-answer profiles below a perfect match.`);
  p(`- Top-5 family concentration: the nearest neighbours are strongly but not exclusively same-family. Including self, same-family slots are **${fmtPct(Math.min(...selfPlay.map((r) => r.top5SameFamilyInclSelf)))}–${fmtPct(Math.max(...selfPlay.map((r) => r.top5SameFamilyInclSelf)))}**; excluding self, **${fmtPct(Math.min(...selfPlay.map((r) => r.top5SameFamilyExclSelf)))}–${fmtPct(Math.max(...selfPlay.map((r) => r.top5SameFamilyExclSelf)))}**.`);
  p('');
  p('## 2. Leave-one-question-out (LOO) jackknife stability');
  p('');
  p('For every profile, each selected question is removed in turn from the API\'s weighted average, the profile is re-scored (rounded to 2 dp) and re-ranked against all 230 database profiles, and the rank shift from the full-question baseline is recorded. A negative signed shift means dropping that question improves the profile\'s rank; a positive shift means it worsens the rank. The table shows the worst single question in each regime; the flag threshold is a question mean absolute shift **> 3 rank positions**.');
  p('');
  p('| Regime | Most volatile question | Mean \\|Δrank\\| | Mean signed Δrank | Max single-profile \\|Δrank\\| | Questions > 3 positions |');
  p('|---|---|---:|---:|---:|---:|');
  for (const r of loo) {
    const t = r.top[0];
    p(`| ${r.regimeLabel} | \`${t.qid}\` | ${fmt(t.meanAbsShift)} | ${fmtSigned(t.meanSignedShift)} | ${t.maxAbsShift} (\`${t.maxShiftProfile}\`) | ${r.flagged.length === 0 ? 'none' : r.flagged.map((x) => `\`${x.qid}\` (${fmt(x.meanAbsShift)})`).join(', ')} |`);
  }
  p('');
  const anyFlag = loo.some((r) => r.flagged.length > 0);
  if (!anyFlag) {
    p(`- **No question breaches the 3-position threshold in any regime.** The full LOO scan covers ${loo.length} regime × ${questionCount} question × ${denomCount} re-rankings; worst mean absolute shift is **${fmt(worstLooMax)}** positions.`);
  } else {
    p('- **Questions over the 3-position threshold** (mean |Δrank|, with max single-profile shift):');
    for (const r of loo) {
      for (const x of r.flagged) p(`  - ${r.regimeLabel} — \`${x.qid}\`: mean ${fmt(x.meanAbsShift)} (signed ${fmtSigned(x.meanSignedShift)}), max ${x.maxAbsShift} on \`${x.maxShiftProfile}\`, ${x.profilesMoved}/${denomCount} profiles moved.`);
    }
  }
  p('');
  p('| Regime | Top-5 most volatile questions (mean \\|Δrank\\|) |');
  p('|---|---|');
  for (const r of loo) {
    p(`| ${r.regimeLabel} | ${r.top.slice(0, 5).map((x) => `\`${x.qid}\` ${fmt(x.meanAbsShift)}`).join(' · ')} |`);
  }
  p('');
  p('The top of this list is the leverage watch-list: these questions individually move average profile rank the most when withheld, so their axis weights or priority values deserve the closest scrutiny if the scoring balance is revised.');
  p('');
  p('## 3. Hyperparameter sensitivity sweep');
  p('');
  p(`Each parameter is moved by −20%, −10%, +10% and +20% individually with the other four at their shipped values. The baseline is the native ${mode} matrix (${denomCount}×${denomCount} = ${(denomCount * denomCount).toLocaleString('en-US')} ordered pairs). Spearman ρ is computed over all pairwise scores using average ranks for ties. **Rank leverage** is defined as the mean of |1 − ρ| across the four perturbations — higher means the ranking is more sensitive to that parameter. The rightmost column gives the worst self-top-1 count seen at any perturbation (out of ${denomCount}).`);
  p('');
  p('| Rank | Parameter (baseline) | ρ at −20% | ρ at −10% | ρ at +10% | ρ at +20% | Rank leverage mean ‖1−ρ‖ | Worst ρ | Mean abs score Δ (pp) | Max abs score Δ (pp) | Self #1 worst |');
  p('|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  sweep.rows.forEach((r, idx) => {
    const byDelta = new Map(r.levels.map((l) => [l.delta, l]));
    p(`| ${idx + 1} | **${r.label}** (${r.baselineValue}) | ${rhoFmt(byDelta.get(-0.2).spearman)} | ${rhoFmt(byDelta.get(-0.1).spearman)} | ${rhoFmt(byDelta.get(0.1).spearman)} | ${rhoFmt(byDelta.get(0.2).spearman)} | **${sciFmt(r.rankLeverage)}** | ${rhoFmt(r.worstSpearman)} | ${fmt(r.meanAbsDelta)} | ${fmt(r.maxAbsDelta)} | ${r.selfTop1Worst}/${denomCount}${r.selfTop1Worst < denomCount ? ` (at ${fmtSigned(r.selfTop1Detail.delta * 100, 0)}%)` : ''} |`);
  });
  p('');
  const topParam = sweep.rows[0];
  p(`- **Highest rank leverage: ${topParam.label}.** Its perturbations produce the largest Spearman loss (mean |1 − ρ| = ${sciFmt(topParam.rankLeverage)}; worst ρ = ${rhoFmt(topParam.worstSpearman)}), i.e. the rank ordering is most dependent on this knob.`);
  p(`- Full leverage order (most → least): ${sweep.rows.map((r, i) => `${i + 1}. ${r.label} (${sciFmt(r.rankLeverage)})`).join('; ')}.`);
  const allTop1 = sweep.rows.every((r) => r.selfTop1Worst === denomCount);
  p(`- Identity recovery under perturbation: ${allTop1 ? `self rank #1 stays **${denomCount}/${denomCount} at every parameter move**` : `**not uniform** — see the self #1 worst column; ${sweep.rows.filter((r) => r.selfTop1Worst < denomCount).map((r) => `${r.label} down to ${r.selfTop1Worst}/${denomCount}`).join(', ')}`}.`);
  const scoreStable = sweep.rows.every((r) => r.worstSpearman > 0.99);
  p(`- ${scoreStable ? 'All four perturbations of every parameter keep ρ above 0.99: the ordering is locally robust, and the leverage numbers should be read as relative, not as evidence that any knob is unstable.' : 'At least one knob pushes ρ below 0.99, so local perturbations of that knob can reorder a meaningful share of pairs.'}`);
  p('');
  p('### Score-range drift under the highest-leverage knob');
  p('');
  p('| Perturbation | Value | Min | p10 | Median | p90 | Max | SD |');
  p('|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const l of topParam.levels) {
    p(`| ${fmtSigned(l.delta * 100, 0)}% | ${l.value.toFixed(3)} | ${fmt(l.distribution.min)} | ${fmt(l.distribution.p10)} | ${fmt(l.distribution.median)} | ${fmt(l.distribution.p90)} | ${fmt(l.distribution.max)} | ${fmt(l.distribution.std)} |`);
  }
  p('');
  p('## 4. Score distribution & dynamic range');
  p('');
  p(`All ${(denomCount * denomCount).toLocaleString('en-US')} ordered pairs of the native ${mode} matrix are included. Percentiles use linear interpolation between order statistics; SD is the population standard deviation (divide by N).`);
  p('');
  p('| Population | N | Min | p10 | Median | Mean | p90 | Max | SD | IQR | Unique scores |');
  p('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  p(`| All ordered pairs (incl. self) | ${dist.all.n.toLocaleString('en-US')} | ${fmt(dist.all.min)} | ${fmt(dist.all.p10)} | ${fmt(dist.all.median)} | ${fmt(dist.all.mean)} | ${fmt(dist.all.p90)} | ${fmt(dist.all.max)} | ${fmt(dist.all.std)} | ${fmt(dist.checks.iqr)} | ${dist.checks.uniqueScores.toLocaleString('en-US')} |`);
  p(`| Off-diagonal only (distinct traditions) | ${dist.offDiagonal.n.toLocaleString('en-US')} | ${fmt(dist.offDiagonal.min)} | ${fmt(dist.offDiagonal.p10)} | ${fmt(dist.offDiagonal.median)} | ${fmt(dist.offDiagonal.mean)} | ${fmt(dist.offDiagonal.p90)} | ${fmt(dist.offDiagonal.max)} | ${fmt(dist.offDiagonal.std)} | ${fmt(dist.offDiagonal.q3 - dist.offDiagonal.q1)} | — |`);
  p('');
  p('| Score band | Pairs | Share |');
  p('|---|---:|---:|');
  for (const b of dist.bins) p(`| ${b.lo}–${b.hi}${b.hi === 100 ? ' (incl.)' : ''} | ${b.count.toLocaleString('en-US')} | ${fmtPct(b.pct)} |`);
  p('');
  p(`- The observed range is **${fmt(dist.all.min)}–${fmt(dist.all.max)}%**, with a middle 80% (p10–p90) of **${fmt(dist.all.p10)}–${fmt(dist.all.p90)}%** and SD **${fmt(dist.all.std)} pp**.`);
  p(`- Share of pairs in the 65–82% band: **${fmtPct(dist.checks.in65to82Pct)}**; below 50%: **${fmtPct(dist.checks.below50Pct)}**; below 60%: **${fmtPct(dist.checks.below60Pct)}**; at/above 80%: **${fmtPct(dist.checks.atLeast80Pct)}**; at/above 90%: **${fmtPct(dist.checks.atLeast90Pct)}**.`);
  p(`- The ordered matrix is asymmetric: **${dist.checks.asymmetricPairs.toLocaleString('en-US')} of ${((denomCount * (denomCount - 1)) / 2).toLocaleString('en-US')}** unordered pairs differ by score (M[i][j] ≠ M[j][i]), with max reverse gap **${fmt(dist.checks.maxAsymmetry)} pp**. This is expected because the API's drag acts on the user side's selections and applies per denom split; reverse directions are therefore reported separately rather than averaged.`);
  const clusterVerdict = dist.checks.in65to82Pct >= 70
    ? 'The alignment percentages are tightly clustered: most pairs sit in the 65–82% band, so the scale uses only a narrow slice of 0–100 and differences between traditions are compressed.'
    : dist.checks.below50Pct < 1 && dist.checks.atLeast90Pct < 1 && dist.checks.uniqueScores < 200
      ? 'The distribution is narrow and sparsely populated at the extremes; the 0–100% scale is not fully exercised.'
      : 'The distribution spans the usable scale rather than clustering in one narrow band, so the percentages separate traditions across a meaningful dynamic range.';
  p(`- ${clusterVerdict} In practical terms, a ${fmt(dist.all.std)} pp SD around a ${fmt(dist.all.median)} median means typical pair-to-pair differences are ${dist.all.std > 15 ? 'large enough to discriminate clearly' : dist.all.std > 8 ? 'moderate' : 'compressed and should be interpreted with the rank ordering, not raw percentage gaps'}.`);
  p('');
  p('## Reading the numbers / limitations');
  p('');
  p(`- The script's native engine is anchored to the live TypeScript engine with ${apiFixtures.compared} captured scores (max mismatch ${apiFixtures.maxAbsDiff.toFixed(4)} pp). It deliberately models the API, not the offline precomputed builder: the two disagree slightly (median ${precomputedDrift.find((r) => r.mode === mode).medianAbsDiff.toFixed(3)} pp, max ${fmt(precomputedDrift.find((r) => r.mode === mode).maxAbsDiff)} pp in ${mode}) because of nested drag and 2-dp rounding. The benchmark regimes are synthetic stress tests, not changes to stored profiles.`);
  p(`- Benchmark 1 changes only the user-side C/T; stored denominations keep their native C/T. Native identity is ${nativeSelf.rankOne}/230 rank #1 (calibrated self-scores ${fmt(nativeSelf.selfScoreMin)}–${fmt(nativeSelf.selfScoreMax)}% because split drag lowers multi-answer self-matches). Forced-slider identity is low ${forcedSelf.find((r) => r.key === 'low').rankOne}/230, medium ${forcedSelf.find((r) => r.key === 'medium').rankOne}/230, high ${forcedSelf.find((r) => r.key === 'high').rankOne}/230; see §1 for the misses and their causes.`);
  p('- Benchmark 2 is single-question deletion at a time; interactions between questions are not explored. A question with high mean |Δrank| is a leverage watch-list candidate, not a proven defect.');
  p('- Benchmark 3 is a local one-at-a-time sweep around the shipped defaults. Certainty-weight and tolerance-curve moves are global across both the similarity amplifier and question-importance factors; silence-factor moves scale the whole silence bundle. Spearman ties are average-ranked, and the all-pairs population counts both directions of each unordered pair, so asymmetric pairs contribute two distinct values.');
  p(`- The shared calibration helper is rank-preserving, so it changes displayed percentages but not any ranking; axis coordinates, certainty/tolerance scores, and internal question distances stay raw. Quick is the production-ready quiz mode; deep and standard remain experimental and are reported only as extended diagnostics.`);
  p('- These are diagnostic results on the configured CSV dataset; no scoring constants or data rows were changed by the diagnostic.');
  p('');
  p('## Reproduce');
  p('');
  p('```bash');
  p(`node scripts/calibrate_scoring.mjs --mode ${mode}`);
  p('```');
  p('');
  p('The script prints this report summary to stdout and rewrites this file; add `--no-write` for a dry run or `--json` for the full metrics object.');
  p('');
  p('Source references: `docs/METHODOLOGY_GUIDE.md`; `scripts/build_precomputed.js`; `shared/rules/scoring.js`; `shared/rules/axis-scores.js`; `theocompass-api/src/calculate-engine.ts`; `theocompass-api/src/calculate.ts`; `theocompass-api/src/split-scores.ts`.');
  p('');
  p(`_Generated by \`scripts/calibrate_scoring.mjs\` from ${sourceInfo.denomRows} denomination rows and ${sourceInfo.questionRows} question rows; dataset version \`${dataVersion}\`._`);
  p('');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
export function gitBranch() {
  try {
    const head = fs.readFileSync(path.join(ROOT, '.git', 'HEAD'), 'utf8').trim();
    if (head.startsWith('ref: refs/heads/')) return head.slice('ref: refs/heads/'.length);
    return head.slice(0, 12);
  } catch {
    return 'unknown';
  }
}

export function timestampParis() {
  const d = new Date();
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Paris',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(d).replace(' ', ' ');
}

function main() {
  const started = Date.now();
  const args = parseArgs(process.argv.slice(2));
  const theoData = loadData();
  const denomCount = theoData.denominations.length;
  const modes = ['quick', 'standard', 'deep'];
  const modelByMode = Object.fromEntries(modes.map((m) => [m, buildQuestionModel(theoData, m)]));
  const questions = modelByMode[args.mode];
  const P = { ...DEFAULT_PARAMS };

  // Native profiles per mode are cheap to build; validation needs the three
  // native matrices. Deep doubles as the primary matrix.
  const nativeProfilesByMode = {};
  const nativeMatrices = {};
  for (const m of modes) {
    const qs = modelByMode[m];
    nativeProfilesByMode[m] = buildProfiles(theoData, qs, null);
    if (m === args.mode) continue; // built below so we reuse it for benchmarks
  }
  const nativeProfiles = nativeProfilesByMode[args.mode];
  const nativeRawMatrix = scoreMatrix(nativeProfiles, nativeProfiles, questions, P, { calibrated: false });
  const nativeMatrix = scoreMatrix(nativeProfiles, nativeProfiles, questions, P);
  nativeMatrices[args.mode] = nativeMatrix;
  for (const m of modes) {
    if (m === args.mode) continue;
    nativeMatrices[m] = scoreMatrix(nativeProfilesByMode[m], nativeProfilesByMode[m], modelByMode[m], P);
  }
  console.error(`[calibrate] native matrices done in ${((Date.now() - started) / 1000).toFixed(1)}s`);

  const precomputedDrift = compareWithPrecomputed(nativeMatrices, modes, theoData);
  // Reference fixtures capture the live API's raw pre-calibration engine output.
  // Score the deep matrix raw, then validate through the same 2-dp boundary.
  const rawDeepMatrix = args.mode === 'deep'
    ? nativeRawMatrix
    : scoreMatrix(nativeProfilesByMode.deep, nativeProfilesByMode.deep, modelByMode.deep, P, { calibrated: false });
  const fixtures = validateApiFixtures(theoData, modelByMode.deep, nativeProfilesByMode.deep, rawDeepMatrix);
  if (fixtures.mismatches.length > 0) {
    throw new Error(`Scoring engine does not match live API reference fixtures: ${JSON.stringify(fixtures.mismatches)}`);
  }

  const selfPlayStart = Date.now();
  const selfPlay = selfPlayBenchmark(theoData, questions, nativeProfiles, nativeMatrix, P);
  console.error(`[calibrate] self-play done in ${((Date.now() - selfPlayStart) / 1000).toFixed(1)}s`);

  const looStart = Date.now();
  const loo = [];
  for (const regime of [
    { key: 'native', label: 'Native', percent: null },
    { key: 'low', label: 'Low (20%)', percent: 20 },
    { key: 'medium', label: 'Medium (50%)', percent: 50 },
    { key: 'high', label: 'High (90%)', percent: 90 },
  ]) {
    const userProfiles = regime.percent === null ? nativeProfiles : buildProfiles(theoData, questions, regime.percent);
    const result = looBenchmark(userProfiles, nativeProfiles, questions, P, theoData);
    result.regimeKey = regime.key;
    result.regimeLabel = regime.percent === null ? 'Native' : regime.label;
    loo.push(result);
    console.error(`[calibrate] LOO ${regime.key} done in ${((Date.now() - looStart) / 1000).toFixed(1)}s`);
  }
  // Keep the per-question detail for JSON but drop giant arrays from report path.
  const looForJson = loo.map((r) => ({ ...r, perQuestion: r.perQuestion }));
  console.error(`[calibrate] LOO total ${((Date.now() - looStart) / 1000).toFixed(1)}s`);

  const sweepStart = Date.now();
  const sweep = sweepBenchmark(nativeProfiles, questions, theoData, nativeMatrix, P);
  console.error(`[calibrate] parameter sweep done in ${((Date.now() - sweepStart) / 1000).toFixed(1)}s`);

  const distStart = Date.now();
  const dist = distributionBenchmark(nativeMatrix, denomCount);
  console.error(`[calibrate] distribution done in ${((Date.now() - distStart) / 1000).toFixed(1)}s`);

  // Data version: same source as precomputed build's manifest (date is
  // day-dependent in computeDataVersion, use the precomputed manifest value
  // when present for stable report citations; fall back to the live version).
  let dataVersion = '';
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'precomputed', 'manifest.json'), 'utf8'));
    dataVersion = manifest.dataVersion || '';
  } catch { /* ignore */ }
  if (!dataVersion) {
    try {
      const { computeDataVersion } = require('./lib/precomputed-data.js');
      dataVersion = computeDataVersion(process.env.THEOCOMPASS_DATA_DIR || path.join(ROOT, 'data'));
    } catch { dataVersion = 'unknown'; }
  }

  const generatedAt = timestampParis();
  const branch = gitBranch();
  const modeLabel = `${args.mode}`;
  const report = renderReport({
    generatedAt,
    gitBranch: branch,
    dataVersion,
    mode: modeLabel,
    questionCount: questions.length,
    denomCount,
    precomputedDrift,
    apiFixtures: fixtures,
    selfPlay,
    loo,
    sweep,
    dist,
    sourceInfo: { denomRows: denomCount, questionRows: theoData.questions.length },
  });

  const payload = {
    generatedAt,
    branch,
    dataVersion,
    mode: args.mode,
    questionCount: questions.length,
    denomCount,
    serialMs: Date.now() - started,
    defaults: P,
    calibration: {
      exponent: SCORE_CALIBRATION_EXPONENT,
      helper: 'calibrateMatchPercentage',
      appliedTo: 'final match percentage outputs only',
    },
    precomputedDrift,
    apiFixtures: fixtures,
    selfPlay: selfPlay.map((r) => ({ ...r, selfRanks: undefined })),
    loo: looForJson,
    sweep: { baseline: sweep.baseline, rows: sweep.rows },
    distribution: dist,
  };

  if (args.write) {
    const outPath = path.isAbsolute(args.outPath) ? args.outPath : path.join(ROOT, args.outPath);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, report, 'utf8');
    console.error(`[calibrate] report written to ${path.relative(ROOT, outPath)} (${((Date.now() - started) / 1000).toFixed(1)}s total)`);
  }

  if (args.json) {
    process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
  } else {
    // Concise stdout digest for interactive runs.
    console.log(report.split('\n').slice(0, 22).join('\n'));
    console.log('');
    console.log('## Parameter leverage');
    console.log(sweep.rows.map((r, i) => `${i + 1}. ${r.label}: rho -20/-10/+10/+20 = ${r.levels.map((l) => rhoFmt(l.spearman)).join(' / ')}; mean |1-rho| = ${sciFmt(r.rankLeverage)}; max |dScore| = ${fmt(r.maxAbsDelta)} pp; self #1 worst ${r.selfTop1Worst}/${denomCount}`).join('\n'));
    console.log('');
    console.log('## Distribution');
    console.log(`all pairs: min ${fmt(dist.all.min)} p10 ${fmt(dist.all.p10)} median ${fmt(dist.all.median)} p90 ${fmt(dist.all.p90)} max ${fmt(dist.all.max)} sd ${fmt(dist.all.std)}; 65-82 band ${fmtPct(dist.checks.in65to82Pct)}`);
    console.log('');
    console.log(`Full report: ${args.write ? args.outPath : '(not written; --no-write)'}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
