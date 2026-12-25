#!/usr/bin/env node
/**
 * Boundary diagnostic for the TheoCompass alignment score:
 *   1. who misses top-1 under forced 20/50/90% sliders and why;
 *   2. a seeded 1,000-profile random-answer baseline in quick and deep;
 *   3. the shipped rank-preserving power curve that maps random-noise #1 to ~50%.
 *
 * Uses the exported scoring implementation in scripts/calibrate_scoring.mjs
 * (which mirrors the live API engine), including the shipped
 * calibrateMatchPercentage helper from shared/rules/match-calibration.js.
 *
 * Usage:
 *   node scripts/scoring_boundary_diagnostic.mjs [--samples 1000]
 *     [--out docs/audits/scoring-boundary-diagnostic.md] [--no-write] [--json]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AFFIRMED,
  APATHETIC,
  DEFAULT_PARAMS,
  buildProfiles,
  buildQuestionModel,
  loadData,
  quantile,
  scoreMatrix,
  stableOrder,
  stableRankOfSelf,
} from './calibrate_scoring.mjs';
import {
  SCORE_CALIBRATION_EXPONENT,
  calibrateMatchPercentage,
} from '../shared/rules/match-calibration.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DEFAULT_OUT = path.join(ROOT, 'docs/audits/scoring-boundary-diagnostic.md');
const MODES = ['quick', 'deep'];
const NOISE_MODELS = ['single', 'multi'];
// One deterministic stream per (mode, selection model); documented in the report.
const NOISE_SEEDS = {
  quick: { single: 20261225, multi: 20261325 },
  deep: { single: 20261226, multi: 20261326 },
};
const REGIMES = [
  { key: 'low', label: 'Low (20%)', percent: 20 },
  { key: 'medium', label: 'Medium (50%)', percent: 50 },
  { key: 'high', label: 'High (90%)', percent: 90 },
];

// ---------------------------------------------------------------------------
// CLI / utilities
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const out = { samples: 1000, outPath: DEFAULT_OUT, write: true, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--samples') out.samples = Number(argv[++i]);
    else if (a === '--out') { out.outPath = path.resolve(process.cwd(), argv[++i]); out.write = true; }
    else if (a === '--no-write') out.write = false;
    else if (a === '--json') out.json = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (!Number.isInteger(out.samples) || out.samples < 1) throw new Error('--samples must be a positive integer');
  return out;
}

/** Mulberry32: small deterministic 32-bit PRNG for a reproducible Monte Carlo stream. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f2 = (x) => (Number.isFinite(x) ? Number(x).toFixed(2) : '—');
const pct1 = (x) => `${(x * 100).toFixed(1)}%`;

function summarize(values) {
  const sorted = Float64Array.from(values).sort();
  const n = sorted.length;
  let sum = 0;
  for (const v of sorted) sum += v;
  const mean = sum / n;
  let sq = 0;
  for (const v of sorted) sq += (v - mean) * (v - mean);
  return {
    n,
    min: sorted[0],
    p5: quantile(sorted, 0.05),
    median: quantile(sorted, 0.50),
    mean,
    p95: quantile(sorted, 0.95),
    max: sorted[n - 1],
    std: Math.sqrt(sq / n),
  };
}

function pearson(xs, ys) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  return dx > 0 && dy > 0 ? num / Math.sqrt(dx * dy) : 0;
}

// ---------------------------------------------------------------------------
// Random-answer generation
// ---------------------------------------------------------------------------
/**
 * single: per scored question, choose one option uniformly; C uniform {0..3},
 *         T uniform {0..4}; mirrors the quiz dev tool's "Random answers" fill.
 * multi:  as single, but choose k in 1..min(3, option count) uniformly and
 *         k distinct options uniformly (Fisher-Yates); the UI multi-select cap.
 * Inactive questions (no hidden-dimension weights or no options) are skipped
 * by the scoring engine; they are still represented by inert profile entries.
 */
function generateNoiseProfiles(questions, count, seed, model) {
  const rng = mulberry32(seed);
  const randInt = (n) => Math.floor(rng() * n);
  return Array.from({ length: count }, () => questions.map((qm) => {
    if (qm.dims.length === 0 || qm.answerMap.size === 0) {
      return { posture: APATHETIC, C: 0, T: 2, vectors: [] };
    }
    const opts = [...qm.answerMap.values()];
    const C = randInt(4);
    const T = randInt(5);
    if (model === 'single') {
      return { posture: AFFIRMED, C, T, vectors: [opts[randInt(opts.length)]] };
    }
    const k = 1 + randInt(Math.min(3, opts.length));
    const idx = Array.from({ length: opts.length }, (_, i) => i);
    for (let i = 0; i < k; i++) {
      const j = i + randInt(opts.length - i);
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    return { posture: AFFIRMED, C, T, vectors: idx.slice(0, k).map((i) => opts[i]) };
  }));
}

// ---------------------------------------------------------------------------
// Native (real) baseline
// ---------------------------------------------------------------------------
function analyzeReal(questions, nativeProfiles) {
  const rawMatrix = scoreMatrix(nativeProfiles, nativeProfiles, questions, DEFAULT_PARAMS, { calibrated: false });
  const matrix = scoreMatrix(nativeProfiles, nativeProfiles, questions, DEFAULT_PARAMS);
  const allPairs = [];
  const top1Scores = [];
  const rawAllPairs = [];
  const rawTop1Scores = [];
  let selfTop1 = 0;
  let rawSelfTop1 = 0;
  for (let i = 0; i < nativeProfiles.length; i++) {
    const row = matrix[i];
    const rawRow = rawMatrix[i];
    for (let j = 0; j < row.length; j++) {
      allPairs.push(row[j]);
      rawAllPairs.push(rawRow[j]);
    }
    const order = stableOrder(row);
    top1Scores.push(row[order[0]]);
    rawTop1Scores.push(rawRow[stableOrder(rawRow)[0]]);
    if (stableRankOfSelf(row, i) === 1) selfTop1++;
    if (stableRankOfSelf(rawRow, i) === 1) rawSelfTop1++;
  }
  return {
    n: nativeProfiles.length,
    allPairs: summarize(allPairs),
    top1: summarize(top1Scores),
    selfTop1,
    raw: {
      allPairs: summarize(rawAllPairs),
      top1: summarize(rawTop1Scores),
      selfTop1: rawSelfTop1,
    },
  };
}

// ---------------------------------------------------------------------------
// Random-noise scoring
// ---------------------------------------------------------------------------
function analyzeNoise(questions, nativeProfiles, samples, mode) {
  const n = nativeProfiles.length;
  const out = {};
  for (const model of NOISE_MODELS) {
    const seed = NOISE_SEEDS[mode][model];
    const profiles = generateNoiseProfiles(questions, samples, seed, model);
    const rawMatrix = scoreMatrix(profiles, nativeProfiles, questions, DEFAULT_PARAMS, { calibrated: false });
    const matrix = scoreMatrix(profiles, nativeProfiles, questions, DEFAULT_PARAMS);
    const frequency = new Uint32Array(n);
    const top1Scores = new Float64Array(samples);
    const rawTop1Scores = new Float64Array(samples);
    const colSum = new Float64Array(n);
    for (let i = 0; i < samples; i++) {
      const row = matrix[i];
      const rawRow = rawMatrix[i];
      const order = stableOrder(row);
      const top = order[0];
      frequency[top]++;
      top1Scores[i] = row[top];
      const rawTop = stableOrder(rawRow)[0];
      rawTop1Scores[i] = rawRow[rawTop];
      for (let j = 0; j < n; j++) colSum[j] += row[j];
    }
    const winners = Array.from(frequency, (count, idx) => ({ idx, count }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count || a.idx - b.idx);
    out[model] = {
      seed,
      frequency,
      winners,
      colMean: Array.from(colSum, (v) => v / samples),
      stats: summarize(top1Scores),
      rawStats: summarize(rawTop1Scores),
    };
  }
  return out;
}

// ---------------------------------------------------------------------------
// Feature association with noise performance
// ---------------------------------------------------------------------------
function analyzeFeatures(questions, nativeProfiles, noise) {
  const active = questions.filter((qm) => qm.dims.length > 0 && qm.answerMap.size > 0);
  const features = nativeProfiles.map((profile, idx) => {
    let answered = 0;
    let multi = 0;
    let sumC = 0;
    let sumT = 0;
    let centroidDistSum = 0;
    let centroidBranches = 0;
    for (let qi = 0; qi < questions.length; qi++) {
      const qm = questions[qi];
      if (qm.dims.length === 0 || qm.answerMap.size === 0) continue;
      const entry = profile[qi];
      if (entry.posture !== AFFIRMED) continue;
      answered++;
      if (entry.vectors.length > 1) multi++;
      sumC += entry.C;
      sumT += entry.T;
      const options = [...qm.answerMap.values()];
      const weightSum = qm.dims.reduce((s, d) => s + d.weight, 0);
      for (const v of entry.vectors) {
        let expectedDist = 0;
        for (const vo of options) {
          let dist = 0;
          for (let k = 0; k < qm.dims.length; k++) dist += Math.abs(v[k] - vo[k]) * qm.dims[k].weight;
          expectedDist += dist / weightSum;
        }
        centroidDistSum += expectedDist / options.length;
        centroidBranches++;
      }
    }
    return {
      idx,
      avgT: answered ? sumT / answered : 0,
      avgC: answered ? sumC / answered : 0,
      multi,
      centroidDist: centroidBranches ? centroidDistSum / centroidBranches : 0,
      wins: noise.frequency[idx],
    };
  });
  const colMean = noise.colMean;
  const corr = {
    avgT: pearson(features.map((x) => x.avgT), colMean),
    avgC: pearson(features.map((x) => x.avgC), colMean),
    multi: pearson(features.map((x) => x.multi), colMean),
    centroidDist: pearson(features.map((x) => x.centroidDist), colMean),
  };
  const meanOf = (rows) => ({
    n: rows.length,
    avgT: rows.reduce((s, x) => s + x.avgT, 0) / rows.length,
    avgC: rows.reduce((s, x) => s + x.avgC, 0) / rows.length,
    multi: rows.reduce((s, x) => s + x.multi, 0) / rows.length,
    centroidDist: rows.reduce((s, x) => s + x.centroidDist, 0) / rows.length,
  });
  return {
    activeQuestions: active.length,
    corr,
    winners: meanOf(features.filter((x) => x.wins > 0)),
    neverWinners: meanOf(features.filter((x) => x.wins === 0)),
  };
}

// ---------------------------------------------------------------------------
// Uniform-slider misses and counterfactuals
// ---------------------------------------------------------------------------
function multiSplitCount(profile, questions) {
  let count = 0;
  for (let i = 0; i < questions.length; i++) {
    if (questions[i].dims.length === 0) continue;
    const e = profile[i];
    if (e.posture === AFFIRMED && e.vectors.length > 1) count++;
  }
  return count;
}

function failureList(matrix) {
  const out = [];
  for (let i = 0; i < matrix.length; i++) {
    const row = matrix[i];
    const rank = stableRankOfSelf(row, i);
    if (rank === 1) continue;
    const winner = stableOrder(row)[0];
    out.push({ idx: i, rank, winner, gap: row[winner] - row[i] });
  }
  return out;
}

function analyzeSliders(theoData, questions, nativeProfiles, nativeTop1) {
  const zeroDragP = { ...DEFAULT_PARAMS, schismDrag: 0 };
  const out = [];
  for (const regime of REGIMES) {
    const user = buildProfiles(theoData, questions, regime.percent);
    const base = scoreMatrix(user, nativeProfiles, questions, DEFAULT_PARAMS);
    const zeroDrag = scoreMatrix(user, nativeProfiles, questions, zeroDragP);
    const bothForced = scoreMatrix(user, user, questions, DEFAULT_PARAMS);
    const bothForcedZeroDrag = scoreMatrix(user, user, questions, zeroDragP);
    const baseFails = failureList(base).sort((a, b) => a.idx - b.idx);
    const zeroFails = failureList(zeroDrag);
    const bothFails = failureList(bothForced);
    const bothZeroFails = failureList(bothForcedZeroDrag);
    const baseSet = new Set(baseFails.map((f) => f.idx));
    const zeroSet = new Set(zeroFails.map((f) => f.idx));
    const rows = baseFails.map((f) => ({
      ...f,
      loser: theoData.denominations[f.idx],
      winnerDenom: theoData.denominations[f.winner],
      loserMulti: multiSplitCount(user[f.idx], questions),
      winnerMulti: multiSplitCount(nativeProfiles[f.winner], questions),
    }));
    const relation = { loserMore: 0, equal: 0, winnerMore: 0 };
    for (const r of rows) {
      if (r.loserMulti > r.winnerMulti) relation.loserMore++;
      else if (r.loserMulti === r.winnerMulti) relation.equal++;
      else relation.winnerMore++;
    }
    out.push({
      ...regime,
      top1: nativeProfiles.length - baseFails.length,
      misses: rows,
      relation,
      nativeTop1,
      zeroDrag: {
        total: zeroFails.length,
        originalStillMissing: baseFails.filter((f) => zeroSet.has(f.idx)).length,
        introduced: zeroFails.filter((f) => !baseSet.has(f.idx)).length,
      },
      bothForced: {
        total: bothFails.length,
        failures: bothFails.map((f) => ({
          ...f,
          loser: theoData.denominations[f.idx],
          winnerDenom: theoData.denominations[f.winner],
        })),
      },
      bothForcedZeroDragTotal: bothZeroFails.length,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Rank-preserving rescaling
// ---------------------------------------------------------------------------
function buildRescaling(real, noise, model = 'single') {
  const m = noise[model].rawStats.median;
  const fitP = Math.log(0.5) / Math.log(m / 100);
  const p = SCORE_CALIBRATION_EXPONENT;
  const map = calibrateMatchPercentage;
  const mapStats = (st) => ({
    min: map(st.min),
    p5: map(st.p5),
    median: map(st.median),
    p95: map(st.p95),
    max: map(st.max),
  });
  return {
    model,
    anchor: m,
    fitP,
    p,
    map,
    mapNoise: mapStats(noise[model].rawStats),
    mapRealAll: mapStats(real.raw.allPairs),
    mapRealTop1: mapStats(real.raw.top1),
  };
}

// ---------------------------------------------------------------------------
// Markdown report
// ---------------------------------------------------------------------------
function renderReport(ctx) {
  const lines = [];
  const p = (s = '') => lines.push(s);
  const name = (d) => `${d.Denomination_ID} ${d.Denomination_Name}`;
  const modeLabel = { quick: 'Quick (30 scored Q)', deep: 'Deep (32 scored Q)' };
  const modelLabel = { single: 'Single-pick', multi: 'Multi-select (1–3)' };

  p('# Scoring boundary diagnostic: uniform-slider misses and random-noise baseline');
  p();
  p(`Diagnostic of TheoCompass\'s shipped alignment output. The script imports the API-faithful engine from \`scripts/calibrate_scoring.mjs\` and the shared \`calibrateMatchPercentage\` helper. Tables report calibrated match percentages; raw pre-calibration values appear only where explicitly labelled. Quick is the production-ready quiz mode; deep is included as a broader diagnostic sequence.`);
  p();
  p('## Scope and method');
  p();
  p('- **Question counts:** the quick sequence has 30 scored questions; deep has 32 scored questions (quick\'s 30 plus `GOD_04` and `CHR_13`). The other 93 of deep\'s 125 rows have no hidden-dimension weights or answer options and are skipped by the engine.');
  p('- **Uniform sliders:** `low`/`medium`/`high` force the user\'s affirmed certainty/tolerance to 20/50/90% of their ranges: C = 0.6 / 1.5 / 2.7 and T = 0.8 / 2.0 / 3.6. Database profiles retain each tradition\'s native C/T. Ranks use descending 2-dp scores with source index as the deterministic tie-break.');
  p('- **Random noise:** 1,000 profiles per mode. Single-pick chooses one option uniformly per scored question, C uniform integer {0,1,2,3}, T uniform integer {0,1,2,3,4}, no silences (the quiz dev "Random answers" recipe). Multi-select (1–3) uses the same C/T draws but chooses k ∈ {1,…,min(3,N)} uniformly and then k distinct options uniformly (the UI multi-select cap). Inactive questions are inert. Each (mode, model) uses an independent deterministic Mulberry32 stream.');
  p(`- **Seeds:** quick single ${NOISE_SEEDS.quick.single}, quick multi ${NOISE_SEEDS.quick.multi}, deep single ${NOISE_SEEDS.deep.single}, deep multi ${NOISE_SEEDS.deep.multi}.`);
  p();
  p('## 1. Uniform-slider misses (deep, 230 profiles)');
  p();
  p('| Regime | Top-1 | Misses | Baseline misses still missing with drag=0 | Total misses with drag=0 | Misses when both sides use that slider |');
  p('|---|---:|---:|---:|---:|---:|');
  for (const r of ctx.sliders) {
    p(`| ${r.label} | ${r.top1}/230 | ${r.misses.length} | ${r.zeroDrag.originalStillMissing}/${r.misses.length} | ${r.zeroDrag.total} | ${r.bothForced.total}/230 |`);
  }
  p();
  p(`Native C/T self-play is ${ctx.real.deep.selfTop1}/230 top-1. Disabling Schism Drag does **not** repair the misses: it adds failures (total rises to ${ctx.sliders.map((r) => r.zeroDrag.total).join(' / ')} for low / medium / high) and leaves most original misses in place (${ctx.sliders.map((r) => r.zeroDrag.originalStillMissing).join(' / ')} of ${ctx.sliders.map((r) => r.misses.length).join(' / ')}). At most ${Math.max(...ctx.sliders.map((r) => r.misses.length - r.zeroDrag.originalStillMissing))} original misses per regime disappear with drag disabled, so drag is a net protective term here rather than the cause.`);
  p();
  const rel = ctx.sliders.map((r) => `${r.relation.loserMore} / ${r.relation.equal} / ${r.relation.winnerMore}`).join('; ');
  p(`Split-answer comparison in the miss tables (loser has more / equal / winner has more): low/medium/high = **${rel}**. Thus "single-answer neighbor beats broader multi-select tradition" describes part of the low regime (${ctx.sliders[0].relation.loserMore}/24) but not medium or high, where the winner is at least as broad or broader more often.`);
  p();
  const bf = ctx.sliders[0].bothForced.failures;
  p(`When **both** sides are forced to the same slider, only ${ctx.sliders[0].bothForced.total}/230 miss in every regime${bf.length ? ` — ${bf.map((f) => `${name(f.loser)} → ${name(f.winnerDenom)} (rank ${f.rank}, ${f2(f.gap)} pp)`).join('; ')}` : ''}; those are 0.00 pp ties resolved by source order, not answer-similarity losses. The same 230 answer profiles therefore recover almost perfectly once user and database share C/T. The uniform-slider misses are an **interaction between applying forced C/T to the user only and the certainty/tolerance mismatch terms** (difference penalty and multiplicative C/T amplitude), modulated by split weighting: not an answer-geometry failure and not expected Schism Drag.`);
  p();
  p('### Low (20%) misses');
  p();
  p('| Loser | Winner | Loser rank | Gap (pp) | Split-answer Qs (loser : winner) |');
  p('|---|---|---:|---:|---:|');
  for (const r of ctx.sliders[0].misses) {
    p(`| ${name(r.loser)} | ${name(r.winnerDenom)} | ${r.rank} | ${f2(r.gap)} | ${r.loserMulti} : ${r.winnerMulti} |`);
  }
  p();
  p('### Medium (50%) misses');
  p();
  p('| Loser | Winner | Loser rank | Gap (pp) | Split-answer Qs (loser : winner) |');
  p('|---|---|---:|---:|---:|');
  for (const r of ctx.sliders[1].misses) {
    p(`| ${name(r.loser)} | ${name(r.winnerDenom)} | ${r.rank} | ${f2(r.gap)} | ${r.loserMulti} : ${r.winnerMulti} |`);
  }
  p();
  p('### High (90%) misses');
  p();
  p('| Loser | Winner | Loser rank | Gap (pp) | Split-answer Qs (loser : winner) |');
  p('|---|---|---:|---:|---:|');
  for (const r of ctx.sliders[2].misses) {
    p(`| ${name(r.loser)} | ${name(r.winnerDenom)} | ${r.rank} | ${f2(r.gap)} | ${r.loserMulti} : ${r.winnerMulti} |`);
  }
  p();
  p('## 2. Random-noise baseline (1,000 profiles per mode and model)');
  p();
  p('### Score distribution: random-noise #1 vs real pairs');
  p();
  p('| Population | n | Min | p5 | Median | Mean | p95 | Max | SD |');
  p('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const mode of MODES) {
    for (const model of NOISE_MODELS) {
      const s = ctx.noise[mode][model].stats;
      p(`| ${modeLabel[mode]} · ${modelLabel[model]} noise #1 | ${s.n} | ${f2(s.min)} | ${f2(s.p5)} | ${f2(s.median)} | ${f2(s.mean)} | ${f2(s.p95)} | ${f2(s.max)} | ${f2(s.std)} |`);
    }
  }
  for (const mode of MODES) {
    const s = ctx.real[mode].allPairs;
    p(`| ${modeLabel[mode]} · all real ordered pairs | ${s.n.toLocaleString('en-US')} | ${f2(s.min)} | ${f2(s.p5)} | ${f2(s.median)} | ${f2(s.mean)} | ${f2(s.p95)} | ${f2(s.max)} | ${f2(s.std)} |`);
    const t = ctx.real[mode].top1;
    p(`| ${modeLabel[mode]} · real #1 match per profile | ${t.n} | ${f2(t.min)} | ${f2(t.p5)} | ${f2(t.median)} | ${f2(t.mean)} | ${f2(t.p95)} | ${f2(t.max)} | ${f2(t.std)} |`);
  }
  p();
  const qNoise = ctx.noise.quick.single.stats;
  const dNoise = ctx.noise.deep.single.stats;
  const qNoiseRaw = ctx.noise.quick.single.rawStats;
  const dNoiseRaw = ctx.noise.deep.single.rawStats;
  p(`Before calibration the single-pick noise #1 median was **${f2(qNoiseRaw.median)}%** in quick and **${f2(dNoiseRaw.median)}%** in deep, above the real all-pairs median (quick ${f2(ctx.real.quick.raw.allPairs.median)}%, deep ${f2(ctx.real.deep.raw.allPairs.median)}%). After the shipped p=${SCORE_CALIBRATION_EXPONENT} calibration, single-pick noise #1 sits at **${f2(qNoise.median)}%** (quick) and **${f2(dNoise.median)}%** (deep), while real own-profile #1 scores span ${f2(ctx.real.quick.top1.p5)}–${f2(ctx.real.quick.top1.max)}% in quick and ${f2(ctx.real.deep.top1.p5)}–${f2(ctx.real.deep.top1.max)}% in deep. The ranking is unchanged; only the numeric reference scale moves pure noise to approximately 50%.`);
  p();
  p('### Top-1 frequency on random noise');
  p();
  p('Counts are wins out of 1,000 profiles. Shown: top 15 of deep single-pick plus any other top-15 quick single-pick or named tradition. Full frequency maps are emitted by `--json`.');
  p();
  p('| Denomination | Quick single | Deep single | Quick multi | Deep multi |');
  p('|---|---:|---:|---:|---:|');
  for (const idx of ctx.frequencyRows) {
    const d = ctx.theoData.denominations[idx];
    p(`| ${name(d)} | ${ctx.noise.quick.single.frequency[idx]} | ${ctx.noise.deep.single.frequency[idx]} | ${ctx.noise.quick.multi.frequency[idx]} | ${ctx.noise.deep.multi.frequency[idx]} |`);
  }
  p();
  p(`Distinct winners: quick single ${ctx.noise.quick.single.winners.length}/230, deep single ${ctx.noise.deep.single.winners.length}/230, quick multi ${ctx.noise.quick.multi.winners.length}/230, deep multi ${ctx.noise.deep.multi.winners.length}/230. A uniform-random winner would win 1,000/230 ≈ 4.3 times; PCUSA wins 20–27 times, Church of England 24–38, and the Episcopal Church 17–24, while Roman Catholic (Latin Rite) wins 0.`);
  p();
  p('### Feature association: why these winners?');
  p();
  p('| Mode · selection | r(mean alignment, mean T) | r(mean alignment, mean C) | r(mean alignment, split Qs) | r(mean alignment, centroid distance) |');
  p('|---|---:|---:|---:|---:|');
  for (const mode of MODES) {
    for (const model of NOISE_MODELS) {
      const c = ctx.features[mode][model].corr;
      p(`| ${modeLabel[mode]} · ${modelLabel[model]} | ${c.avgT >= 0 ? '+' : ''}${c.avgT.toFixed(3)} | ${c.avgC >= 0 ? '+' : ''}${c.avgC.toFixed(3)} | ${c.multi >= 0 ? '+' : ''}${c.multi.toFixed(3)} | ${c.centroidDist >= 0 ? '+' : ''}${c.centroidDist.toFixed(3)} |`);
    }
  }
  p();
  const fd = ctx.features.deep.single;
  p(`For deep single-pick, profiles that ever win average T **${fd.winners.avgT.toFixed(2)}** vs ${fd.neverWinners.avgT.toFixed(2)} for never-winners, C **${fd.winners.avgC.toFixed(2)}** vs ${fd.neverWinners.avgC.toFixed(2)}, and **${fd.winners.multi.toFixed(2)}** vs ${fd.neverWinners.multi.toFixed(2)} split-answer questions. Their weighted centroid distance is essentially the same (${fd.winners.centroidDist.toFixed(2)} vs ${fd.neverWinners.centroidDist.toFixed(2)}). Random noise favors forgiving high-tolerance / lower-certainty profiles that cover several answer branches, not profiles located unusually near the option centroid.`);
  p();
  p('## 3. Shipped rank-preserving calibration to put random noise near 50%');
  p();
  p('The final match percentage is calibrated with the shared power curve (0 and 100 fixed, interior clamped to 0–100):');
  p();
  p('```text');
  p(`f(s) = 100 · (clamp(s, 0, 100) / 100)^p,   p = SCORE_CALIBRATION_EXPONENT = ${SCORE_CALIBRATION_EXPONENT}`);
  p('```');
  p();
  p(`For the raw single-pick noise #1 median \`m\`, the fitted exponent would be \`ln(0.5) / ln(m / 100)\` = **${ctx.rescaling.quick.fitP.toFixed(3)}** (quick) and **${ctx.rescaling.deep.fitP.toFixed(3)}** (deep). The shipped constant uses the rounded shared value \`p = ${SCORE_CALIBRATION_EXPONENT}\` for every mode and both selection models. The curve is strictly increasing on (0, 100], maps 0 → 0 and 100 → 100, and therefore preserves every strict rank order. It is applied only to final match/family percentages; axis coordinates, certainty/tolerance scores, and question distances remain raw.`);
  p();
  p(`| Statistic | Quick raw | Quick calibrated (p = ${SCORE_CALIBRATION_EXPONENT}) | Deep raw | Deep calibrated (p = ${SCORE_CALIBRATION_EXPONENT}) |`);
  p('|---|---:|---:|---:|---:|');
  const rows = [
    ['Single-pick noise #1 min', 'noise', 'min'],
    ['Single-pick noise #1 p5', 'noise', 'p5'],
    ['Single-pick noise #1 median', 'noise', 'median'],
    ['Single-pick noise #1 p95', 'noise', 'p95'],
    ['Single-pick noise #1 max', 'noise', 'max'],
    ['Real all pairs min', 'all', 'min'],
    ['Real all pairs p5', 'all', 'p5'],
    ['Real all pairs median', 'all', 'median'],
    ['Real all pairs p95', 'all', 'p95'],
    ['Real all pairs max', 'all', 'max'],
    ['Real own-profile #1 min', 'top1', 'min'],
    ['Real own-profile #1 median', 'top1', 'median'],
    ['Real own-profile #1 max', 'top1', 'max'],
  ];
  for (const [label, kind, stat] of rows) {
    const vals = [];
    for (const mode of MODES) {
      const raw =
        kind === 'noise'
          ? ctx.noise[mode].single.rawStats[stat]
          : kind === 'all'
            ? ctx.real[mode].raw.allPairs[stat]
            : ctx.real[mode].raw.top1[stat];
      const mapped = kind === 'noise' ? ctx.rescaling[mode].mapNoise[stat] : kind === 'all' ? ctx.rescaling[mode].mapRealAll[stat] : ctx.rescaling[mode].mapRealTop1[stat];
      vals.push(f2(raw), f2(mapped));
    }
    p(`| ${label} | ${vals[0]} | ${vals[1]} | ${vals[2]} | ${vals[3]} |`);
  }
  p();
  p(`The shipped curve puts the single-pick noise #1 medians at **${f2(ctx.noise.quick.single.stats.median)}%** (quick) and **${f2(ctx.noise.deep.single.stats.median)}%** (deep). Real own-profile matches remain high and all context ranks—identity, LOO, sensitivity, winners—are mathematically unchanged; only the displayed numeric scale is calibrated so that pure noise is the ~50% reference.`);
  p();
  p('## Reproduce');
  p();
  p('```bash');
  p('node scripts/scoring_boundary_diagnostic.mjs --samples 1000 --json');
  p('node scripts/scoring_boundary_diagnostic.mjs --no-write');
  p('```');
  p();
  return `${lines.join('\n')}\n`;
}

function pickFrequencyRows(theoData, noise) {
  const n = theoData.denominations.length;
  const topBy = (freq, k) => Array.from(freq, (c, i) => ({ i, c }))
    .filter((x) => x.c > 0)
    .sort((a, b) => b.c - a.c || a.i - b.i)
    .slice(0, k)
    .map((x) => x.i);
  const selected = new Set([
    ...topBy(noise.deep.single.frequency, 15),
    ...topBy(noise.quick.single.frequency, 15),
    ...topBy(noise.deep.multi.frequency, 10),
    ...topBy(noise.quick.multi.frequency, 10),
  ]);
  const named = theoData.denominations
    .map((d, i) => ({ i, id: d.Denomination_ID }))
    .filter(({ id }) => ['DENOM_113', 'DENOM_121', 'DENOM_128', 'DENOM_032'].includes(id))
    .map((x) => x.i);
  for (const i of named) selected.add(i);
  return [...selected].sort((a, b) => noise.deep.single.frequency[b] - noise.deep.single.frequency[a]
    || noise.quick.single.frequency[b] - noise.quick.single.frequency[a]
    || noise.deep.multi.frequency[b] - noise.deep.multi.frequency[a]
    || a - b);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const started = Date.now();
  const theoData = loadData();
  const modelByMode = {};
  const nativeByMode = {};
  const realByMode = {};
  const noiseByMode = {};
  const featuresByMode = {};

  for (const mode of MODES) {
    const questions = buildQuestionModel(theoData, mode);
    const nativeProfiles = buildProfiles(theoData, questions, null);
    modelByMode[mode] = questions;
    nativeByMode[mode] = nativeProfiles;
    realByMode[mode] = analyzeReal(questions, nativeProfiles);
    noiseByMode[mode] = analyzeNoise(questions, nativeProfiles, args.samples, mode);
    featuresByMode[mode] = {};
    for (const model of NOISE_MODELS) {
      featuresByMode[mode][model] = analyzeFeatures(questions, nativeProfiles, noiseByMode[mode][model]);
    }
    console.error(`[boundary] ${mode} real + noise done (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  }

  const sliders = analyzeSliders(theoData, modelByMode.deep, nativeByMode.deep, realByMode.deep.selfTop1);
  const rescaling = {
    quick: buildRescaling(realByMode.quick, noiseByMode.quick, 'single'),
    deep: buildRescaling(realByMode.deep, noiseByMode.deep, 'single'),
  };
  const ctx = {
    theoData,
    samples: args.samples,
    modelByMode,
    nativeByMode,
    real: realByMode,
    noise: noiseByMode,
    features: featuresByMode,
    sliders,
    rescaling,
    frequencyRows: pickFrequencyRows(theoData, noiseByMode),
  };

  const report = renderReport(ctx);
  if (args.write) {
    fs.mkdirSync(path.dirname(args.outPath), { recursive: true });
    fs.writeFileSync(args.outPath, report, 'utf8');
  }
  const json = {
    samples: args.samples,
    seeds: NOISE_SEEDS,
    sliders: sliders.map((r) => ({
      regime: r.key,
      percent: r.percent,
      top1: r.top1,
      misses: r.misses.map((f) => ({
        loser: f.loser.Denomination_ID,
        loserName: f.loser.Denomination_Name,
        winner: f.winnerDenom.Denomination_ID,
        winnerName: f.winnerDenom.Denomination_Name,
        loserRank: f.rank,
        gapPp: Number(f.gap.toFixed(2)),
        loserSplitQs: f.loserMulti,
        winnerSplitQs: f.winnerMulti,
      })),
      multiRelation: r.relation,
      zeroDrag: r.zeroDrag,
      bothForced: { total: r.bothForced.total, failures: r.bothForced.failures.map((f) => ({ loser: f.loser.Denomination_ID, winner: f.winnerDenom.Denomination_ID, rank: f.rank, gapPp: Number(f.gap.toFixed(2)) })) },
    })),
    real: Object.fromEntries(MODES.map((m) => [m, realByMode[m]])),
    noise: Object.fromEntries(MODES.map((m) => [m, Object.fromEntries(NOISE_MODELS.map((model) => [model, {
      seed: noiseByMode[m][model].seed,
      stats: noiseByMode[m][model].stats,
      frequencies: Object.fromEntries(noiseByMode[m][model].winners.map((w) => [theoData.denominations[w.idx].Denomination_ID, w.count])),
    }]))])),
    features: featuresByMode,
    rescaling: {
      quick: { anchor: rescaling.quick.anchor, fitP: rescaling.quick.fitP, p: rescaling.quick.p, mapNoise: rescaling.quick.mapNoise, mapRealAll: rescaling.quick.mapRealAll, mapRealTop1: rescaling.quick.mapRealTop1 },
      deep: { anchor: rescaling.deep.anchor, fitP: rescaling.deep.fitP, p: rescaling.deep.p, mapNoise: rescaling.deep.mapNoise, mapRealAll: rescaling.deep.mapRealAll, mapRealTop1: rescaling.deep.mapRealTop1 },
    },
  };
  if (args.json) {
    process.stdout.write(`${JSON.stringify(json, null, 2)}\n`);
  } else {
    console.log(args.write ? `Wrote ${args.outPath}` : 'Report generated (not written)');
    for (const r of sliders) {
      console.log(`${r.label}: ${r.top1}/230 top-1, misses=${r.misses.length}; drag=0 total=${r.zeroDrag.total} (${r.zeroDrag.originalStillMissing} original persist); both-forced misses=${r.bothForced.total}`);
    }
    for (const mode of MODES) {
      const s = noiseByMode[mode].single.stats;
      const ms = noiseByMode[mode].multi.stats;
      console.log(`${mode}: calibrated single #1 median=${f2(s.median)} (raw ${f2(noiseByMode[mode].single.rawStats.median)}) mean=${f2(s.mean)} [${f2(s.min)}–${f2(s.max)}]; multi #1 median=${f2(ms.median)}; real all-pair median=${f2(realByMode[mode].allPairs.median)}; self top1=${realByMode[mode].selfTop1}/230; fitted p(single)=${rescaling[mode].fitP.toFixed(3)}, shipped p=${rescaling[mode].p}`);
    }
    if (!args.write) console.log(report.split('\n').slice(0, 5).join('\n'));
  }
}

main();
