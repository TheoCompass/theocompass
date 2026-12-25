#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.THEOCOMPASS_DATA_DIR || path.join(ROOT, 'data');
const OUT_DIR = process.env.THEOCOMPASS_OUT_DIR || path.join(ROOT, 'precomputed');
const EVAL_ONLY = process.env.THEOCOMPASS_EVAL_ONLY === '1';
const {
  certaintyImportance,
  certaintyScore,
  toleranceImportance,
  toleranceScore,
} = require(path.join(ROOT, 'shared', 'rules', 'axis-scores.js'));
const { calibrateMatchPercentage } = require(path.join(ROOT, 'shared', 'rules', 'match-calibration.js'));
const { buildTheoDataFromCSVs, computeDataVersion } = require(path.join(__dirname, 'lib', 'precomputed-data.js'));
const { buildFamilyProfiles } = require(path.join(__dirname, 'lib', 'precomputed-families.js'));
const { writeOverallMatrixCsv, writeSummaryCsv, writePairwiseJson } = require(path.join(__dirname, 'lib', 'precomputed-output.js'));
const theoData = buildTheoDataFromCSVs(DATA_DIR);
fs.mkdirSync(OUT_DIR, { recursive: true });
const TC = {
  DIMS: [
    'Theol_Cons_Lib', 'Social_Cons_Lib', 'Counter_Pro_Modern', 'Super_Nat',
    'Cult_Sep_Eng', 'Cleric_Egal', 'Div_Hum_Agency', 'Commun_Indiv',
    'Liturg_Spont', 'Sacram_Funct', 'Literal_Crit', 'Intellect_Exper'
  ],
  P_EXP: 3,
  K_REJECT: 10,
  NORM_FLOOR: 215,
  POSTURE: { AFFIRMED: 'affirmed', APATHETIC: 'apathetic', HOSTILE: 'hostile' }
};
function getAnswerDimScores(qid, answerText) {
  return theoData.answerKey?.[qid]?.[answerText] ?? {};
}
function getTheologicalLabel(qid, answerText) {
  return theoData.answerKey?.[qid]?.[answerText]?.Theological_Label ?? null;
}
function getRelevantDims(qid) {
  const hd = theoData.hiddenDimensions ?? {};
  const weights = hd[qid] ?? {};
  return Object.entries(weights)
    .filter(([, w]) => w > 0)
    .map(([dim, weight]) => ({ dim, weight }));
}
function postureFactor(posture) {
  if (posture === TC.POSTURE.AFFIRMED) return 1.0;
  if (posture === TC.POSTURE.HOSTILE) return 0.75;
  return 0.20;
}
function importanceSide(posture, C, T) {
  return postureFactor(posture) * toleranceImportance(T) * certaintyImportance(C);
}
function baseWeight(priorityScore) { return Math.pow((priorityScore ?? 5) / 10, TC.P_EXP); }
function getSilenceCase(postureA, postureB) {
  const aOk = postureA === TC.POSTURE.AFFIRMED;
  const bOk = postureB === TC.POSTURE.AFFIRMED;
  if (aOk && bOk) return 0;
  if (!aOk && !bOk) return 3;
  const silentSide = aOk ? postureB : postureA;
  return silentSide === TC.POSTURE.HOSTILE ? 2 : 1;
}
function computeDimSim(zA, zB, C_A, T_A, C_B, T_B, postureA, postureB, silenceCase) {
  let d_dim = 0;
  let rejectionPenalty = 0;
  switch (silenceCase) {
    case 3: d_dim = 0; break;
    case 1: d_dim = 50; break;
    case 2:
      d_dim = 50;
      rejectionPenalty = TC.K_REJECT * ((importanceSide(postureA, C_A, T_A) + importanceSide(postureB, C_B, T_B)) / 2);
      break;
    default: d_dim = Math.abs(zA - zB);
  }
  const c_amp = 1 + ((C_A + C_B) / 6);
  const t_amp = (0.5 + (((4 - T_A) + (4 - T_B)) * 2.5 / 8)) + (Math.abs(T_A - T_B) / 8);
  const d_post = 5 * (Math.abs(C_A - C_B) + Math.abs(T_A - T_B));
  const totalDist = (d_dim * c_amp * t_amp) + d_post + rejectionPenalty;
  const ceiling = Math.max(d_dim * 6.0 + 35, TC.NORM_FLOOR);
  return Math.max(0, Math.min(100, (1 - totalDist / ceiling) * 100));
}
function computeSubScore(ansA, ansB, C_A, T_A, C_B, T_B, postureA, postureB, qid, priority) {
  const relevantDims = getRelevantDims(qid);
  if (relevantDims.length === 0) return null;
  const bw = baseWeight(priority);
  const silenceCase = getSilenceCase(postureA, postureB);
  const scoresA = silenceCase === 0 ? getAnswerDimScores(qid, ansA) : {};
  const scoresB = silenceCase === 0 ? getAnswerDimScores(qid, ansB) : {};
  let weightedSum = 0, totalWeight = 0;
  for (const { dim, weight } of relevantDims) {
    if (silenceCase === 0 && (scoresA[dim] == null || scoresB[dim] == null)) continue;
    const zA = scoresA[dim] ?? 50;
    const zB = scoresB[dim] ?? 50;
    const dimW = (weight / 100) * bw;
    const sim = computeDimSim(zA, zB, C_A, T_A, C_B, T_B, postureA, postureB, silenceCase);
    weightedSum += sim * dimW;
    totalWeight += dimW;
  }
  return totalWeight > 0 ? weightedSum / totalWeight : null;
}
function computeQuestionSimilarity(entryA, entryB, question) {
  const qid = question.Question_ID;
  const priority = question.Priority_Score ?? 5;
  const aAnswers = entryA?.answers ?? [];
  const bAnswers = entryB?.answers ?? [];
  const aPosture = entryA?.posture ?? TC.POSTURE.APATHETIC;
  const bPosture = entryB?.posture ?? TC.POSTURE.APATHETIC;
  const C_A = entryA?.C ?? 0, T_A = entryA?.T ?? 2;
  const C_B = entryB?.C ?? 0, T_B = entryB?.T ?? 2;
  const aList = aAnswers.length > 0 ? aAnswers : [null];
  const bList = bAnswers.length > 0 ? bAnswers : [null];
  const nA = aList.length, nB = bList.length;
  const subScores = [];
  for (const ansA of aList) {
    for (const ansB of bList) {
      const pA = aPosture;
      const pB = bPosture;
      const score = computeSubScore(ansA, ansB, C_A, T_A, C_B, T_B, pA, pB, qid, priority);
      if (score !== null) subScores.push(score);
    }
  }
  if (subScores.length === 0) return null;
  const S_best = Math.max(...subScores);
  const S_avg = subScores.reduce((a, s) => a + s, 0) / subScores.length;
  const F_A = nA > 1 ? ((4 - T_A) / 4) * (C_A / 3) : 0;
  const F_B = nB > 1 ? ((4 - T_B) / 4) * (C_B / 3) : 0;
  const F_schism = Math.max(F_A, F_B);
  return S_best - ((S_best - S_avg) * F_schism);
}
function normalizeDoctrineEntry(doc) {
  if (!doc || !doc.answers || doc.answers.length === 0) {
    const posture = doc?.posture === TC.POSTURE.HOSTILE ? TC.POSTURE.HOSTILE : TC.POSTURE.APATHETIC;
    return { answers: [], C: doc?.C ?? 0, T: doc?.T ?? 2, posture, silence: doc?.silence === true };
  }
  return { answers: doc.answers, C: doc.C ?? 0, T: doc.T ?? 2, posture: TC.POSTURE.AFFIRMED };
}
function getDenomProfile(denomination) {
  const profile = {};
  for (const [qid, doc] of Object.entries(denomination.doctrines ?? {})) {
    profile[qid] = normalizeDoctrineEntry(doc);
  }
  return profile;
}
function computePairTotalSimilarity(profileA, profileB, activeQids = null) {
  let weightedSum = 0, totalWeight = 0;
  for (const question of theoData.questions) {
    if (activeQids && !activeQids.has(question.Question_ID)) continue;
    const qid = question.Question_ID;
    const bw = baseWeight(question.Priority_Score ?? 5);
    const entryA = profileA[qid] ?? { answers: [], C: 0, T: 2, posture: TC.POSTURE.APATHETIC };
    const entryB = profileB[qid] ?? { answers: [], C: 0, T: 2, posture: TC.POSTURE.APATHETIC };
    const qSim = computeQuestionSimilarity(entryA, entryB, question);
    if (qSim === null) continue;
    const impA = importanceSide(entryA.posture, entryA.C, entryA.T);
    const impB = importanceSide(entryB.posture, entryB.C, entryB.T);
    const effW = bw * ((impA + impB) / 2);
    weightedSum += qSim * effW;
    totalWeight += effW;
  }
  return totalWeight > 0
    ? Math.round(calibrateMatchPercentage(weightedSum / totalWeight) * 1000) / 1000
    : null;
}
function computeDimCoords(profileAnswers, activeQids = null) {
  const coords = {};
  for (const dim of TC.DIMS) {
    let weightedSum = 0, totalWeight = 0;
    for (const question of theoData.questions) {
      if (activeQids && !activeQids.has(question.Question_ID)) continue;
      const qid = question.Question_ID;
      const dimWRaw = theoData.hiddenDimensions?.[qid]?.[dim];
      if (!(dimWRaw > 0)) continue;
      const entry = profileAnswers[qid];
      const answers = entry?.answers ?? [];
      if (!answers.length) continue;
      const bw = baseWeight(question.Priority_Score ?? 5);
      const dimWLin = (dimWRaw / 100) * bw;
      const postureW = postureFactor(entry.posture ?? TC.POSTURE.AFFIRMED) * toleranceImportance(entry.T ?? 2) * certaintyImportance(entry.C ?? 0);
      for (const ans of answers) {
        const dimScore = getAnswerDimScores(qid, ans)[dim];
        if (dimScore == null) continue;
        const w = (dimWLin * postureW) / answers.length;
        weightedSum += dimScore * w;
        totalWeight += w;
      }
    }
    coords[dim] = totalWeight > 0 ? Math.round((weightedSum / totalWeight) * 1000) / 1000 : null;
  }
  return coords;
}
function computeToleranceScore(profileAnswers, activeQids = null) {
  const samples = [];
  for (const question of theoData.questions) {
    if (activeQids && !activeQids.has(question.Question_ID)) continue;
    const entry = profileAnswers[question.Question_ID];
    if (!entry || entry.posture !== TC.POSTURE.AFFIRMED) continue;
    samples.push({ certainty: entry.C ?? 0, tolerance: entry.T ?? 2 });
  }
  return toleranceScore(samples).score;
}
function computeCertaintyScore(profileAnswers, activeQids = null) {
  const samples = [];
  for (const question of theoData.questions) {
    if (activeQids && !activeQids.has(question.Question_ID)) continue;
    const entry = profileAnswers[question.Question_ID];
    if (!entry || entry.posture !== TC.POSTURE.AFFIRMED) continue;
    samples.push({ certainty: entry.C ?? 0, tolerance: entry.T ?? 2 });
  }
  return certaintyScore(samples).score;
}
function buildLabelProfile(profileAnswers, activeQids = null) {
  const labels = [];
  for (const question of theoData.questions) {
    if (activeQids && !activeQids.has(question.Question_ID)) continue;
    const qid = question.Question_ID;
    const entry = profileAnswers[qid];
    if (!entry || entry.posture !== TC.POSTURE.AFFIRMED) continue;
    for (const ans of (entry.answers ?? [])) {
      const label = getTheologicalLabel(qid, ans);
      if (label) labels.push({ label, C: entry.C ?? 0, T: entry.T ?? 2, qid, answer: ans });
    }
  }
  return labels.sort((a, b) => b.C - a.C || a.T - b.T || a.label.localeCompare(b.label));
}
function computeQuestionDimStats(profileAnswers, qid) {
  const relevantDims = getRelevantDims(qid);
  const entry = profileAnswers[qid] ?? { answers: [], C: 0, T: 2, posture: TC.POSTURE.APATHETIC };
  const out = {
    qid,
    answered: entry.answers.length > 0 || entry.silence === true,
    C: entry.C,
    T: entry.T,
    posture: entry.posture,
    splitCount: entry.answers.length,
    labels: (entry.answers ?? []).map(ans => getTheologicalLabel(qid, ans)).filter(Boolean),
    dimensions: {}
  };
  for (const { dim, weight } of relevantDims) {
    const vals = (entry.answers ?? []).map(ans => getAnswerDimScores(qid, ans)[dim]).filter(v => v != null).map(Number);
    out.dimensions[dim] = {
      weight,
      min: vals.length ? Math.min(...vals) : null,
      max: vals.length ? Math.max(...vals) : null,
      avg: vals.length ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(3)) : null,
      values: vals
    };
  }
  return out;
}
function aggregateDimensionStats(profileAnswers, activeQids = null) {
  const result = {};
  for (const dim of TC.DIMS) {
    let weightedSum = 0, totalWeight = 0;
    const seen = [];
    for (const question of theoData.questions) {
      if (activeQids && !activeQids.has(question.Question_ID)) continue;
      const qid = question.Question_ID;
      const dimWRaw = theoData.hiddenDimensions?.[qid]?.[dim];
      if (!(dimWRaw > 0)) continue;
      const entry = profileAnswers[qid];
      const answers = entry?.answers ?? [];
      if (!answers.length) continue;
      const bw = baseWeight(question.Priority_Score ?? 5);
      const dimWLin = (dimWRaw / 100) * bw;
      const postureW = postureFactor(entry.posture ?? TC.POSTURE.AFFIRMED) * toleranceImportance(entry.T ?? 2) * certaintyImportance(entry.C ?? 0);
      for (const ans of answers) {
        const v = getAnswerDimScores(qid, ans)[dim];
        if (v == null) continue;
        seen.push(Number(v));
        const w = (dimWLin * postureW) / answers.length;
        weightedSum += v * w;
        totalWeight += w;
      }
    }
    result[dim] = {
      avg: totalWeight > 0 ? Number((weightedSum / totalWeight).toFixed(3)) : null,
      min: seen.length ? Math.min(...seen) : null,
      max: seen.length ? Math.max(...seen) : null,
      count: seen.length
    };
  }
  return result;
}
function modeQuestionSet(mode) { return new Set(theoData.quizSequences?.[mode] ?? []); }
function emptyEntry() { return { answers: [], C: 0, T: 2, posture: TC.POSTURE.APATHETIC }; }
function buildProfiles() {
  const profiles = {};
  for (const denom of theoData.denominations) {
    const profile = getDenomProfile(denom);
    const perQuestion = {};
    for (const q of theoData.questions) perQuestion[q.Question_ID] = computeQuestionDimStats(profile, q.Question_ID);
    const modes = {};
    for (const mode of Object.keys(theoData.quizSequences)) {
      const activeQids = modeQuestionSet(mode);
      modes[mode] = {
        dimCoords: computeDimCoords(profile, activeQids),
        toleranceScore: computeToleranceScore(profile, activeQids),
        certaintyScore: computeCertaintyScore(profile, activeQids),
        dimensionStats: aggregateDimensionStats(profile, activeQids),
        labels: buildLabelProfile(profile, activeQids)
      };
    }
    profiles[denom.Denomination_ID] = {
      denomination: {
        id: denom.Denomination_ID,
        name: denom.Denomination_Name || denom.Name,
        family: denom.Denomination_Family,
        founded: denom.Founded_Year,
        region: denom.Region_Origin,
        description: denom.Description
      },
      perQuestion,
      modes
    };
  }
  return profiles;
}
function buildPairwise() {
  const denoms = theoData.denominations;
  const profiles = Object.fromEntries(denoms.map(d => [d.Denomination_ID || d.Name, getDenomProfile(d)]));
  const denomMeta = denoms.map(d => ({ id: d.Denomination_ID || d.Name, name: d.Denomination_Name || d.Name }));
  const pairwise = {};
  for (const mode of Object.keys(theoData.quizSequences)) {
    const activeQids = modeQuestionSet(mode);
    const overall = [];
    const byQuestion = {};
    for (const qid of activeQids) byQuestion[qid] = [];
    for (let i = 0; i < denoms.length; i++) {
      for (let j = i; j < denoms.length; j++) {
        const a = denoms[i], b = denoms[j];
        const aId = a.Denomination_ID || a.Name;
        const bId = b.Denomination_ID || b.Name;
        const profileA = profiles[aId], profileB = profiles[bId];
        overall.push({ a: aId, b: bId, similarity: computePairTotalSimilarity(profileA, profileB, activeQids) });
        for (const q of theoData.questions) {
          if (!activeQids.has(q.Question_ID)) continue;
          const qa = profileA[q.Question_ID] ?? emptyEntry();
          const qb = profileB[q.Question_ID] ?? emptyEntry();
          byQuestion[q.Question_ID].push({ a: aId, b: bId, similarity: computeQuestionSimilarity(qa, qb, q) });
        }
      }
    }
    pairwise[mode] = { denominations: denomMeta, overall, byQuestion };
  }
  return pairwise;
}
function main() {
  const dataVersion = computeDataVersion(DATA_DIR);
  fs.writeFileSync(path.join(OUT_DIR, 'dataset_version.txt'), dataVersion + '\n');
  const profiles = buildProfiles();
  const pairwise = buildPairwise();
  const familyProfiles = buildFamilyProfiles(profiles, theoData.families);
  const exportData = {
    denominations: profiles,
    families: familyProfiles,
    meta: { dataVersion, generatedAt: new Date().toISOString() }
  };
  fs.writeFileSync(path.join(OUT_DIR, 'denomination_profiles.json'), JSON.stringify(exportData, null, 2));
  if (!EVAL_ONLY) {
    console.log("Writing pairwise JSON in chunks to avoid memory limits...");
    writePairwiseJson(pairwise, path.join(OUT_DIR, 'pairwise_alignment.json'));
  }
  writeSummaryCsv(profiles, path.join(OUT_DIR, 'denomination_mode_summary.csv'), TC.DIMS);
  for (const mode of Object.keys(pairwise)) {
    writeOverallMatrixCsv(pairwise[mode], theoData.denominations, path.join(OUT_DIR, `pairwise_overall_${mode}.csv`));
  }
  const evalFiles = [];
  if (EVAL_ONLY) {
    const questionMeans = {};
    for (const [mode, modePairwise] of Object.entries(pairwise)) {
      questionMeans[mode] = {};
      for (const [qid, rows] of Object.entries(modePairwise.byQuestion)) {
        const values = rows.map(row => row.similarity).filter(value => typeof value === 'number');
        questionMeans[mode][qid] = values.length
          ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(6))
          : null;
      }
    }
    const questionMeanFile = 'question_mean_similarity.json';
    fs.writeFileSync(path.join(OUT_DIR, questionMeanFile), JSON.stringify(questionMeans));
    evalFiles.push(questionMeanFile);
  }
  const manifest = {
    generatedAt: new Date().toISOString(),
    dataVersion,
    denominations: theoData.denominations.length,
    questions: theoData.questions.length,
    modes: Object.fromEntries(Object.entries(theoData.quizSequences).map(([k, v]) => [k, v.length])),
    files: ['denomination_profiles.json', ...(EVAL_ONLY ? [] : ['pairwise_alignment.json']), 'denomination_mode_summary.csv', ...Object.keys(pairwise).map(mode => `pairwise_overall_${mode}.csv`), ...evalFiles]
  };
  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('✅ Precomputed files written successfully to:', OUT_DIR);
  console.log(JSON.stringify(manifest, null, 2));
}
main();
