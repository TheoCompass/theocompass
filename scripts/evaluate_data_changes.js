#!/usr/bin/env node
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const {
  DATA_FILES, readSnapshotData, applyBlankPolicyToTsv, diffSnapshots, parseMatrixCsv,
  compareMatrices, compareQuestionMeans, compareProfiles, familyMetrics, qidsForMode,
  snapshotFromFiles, compareAnswerIds, factorCombinations, twoFactorEffects,
  multiFactorEffects, mixParameterFiles, computeRawStats, matrixSummary, extractProfileMaps, mean,
} = require('./lib/data-eval.js');
const { DEFAULT_BASELINE, MIX_FACTORS, HELP, parseArgs, resolveFactorGroups } = require('./lib/data-eval-cli.js');
const {
  fmt, truncate, formatReport, formatFactorReport, formatParameterMixReport,
} = require('./lib/data-eval-format.js');

const REPO = path.resolve(__dirname, '..');
function git(args, encoding = 'utf8') {
  return execFileSync('git', args, { cwd: REPO, encoding, maxBuffer: 100 * 1024 * 1024 });
}
function resolveCommit(ref) {
  try { return git(['rev-parse', '--verify', `${ref}^{commit}`]).trim(); }
  catch { throw new Error(`cannot resolve git ref: ${ref}`); }
}
function readSnapshotFiles(source) {
  const files = {};
  if (source === 'worktree') {
    for (const name of Object.values(DATA_FILES)) files[name] = fs.readFileSync(path.join(REPO, 'data', name));
  } else {
    const sha = resolveCommit(source);
    for (const name of Object.values(DATA_FILES)) {
      files[name] = git(['show', `${sha}:data/${name}`], 'buffer');
    }
    return { files, sha };
  }
  return { files, sha: git(['rev-parse', 'HEAD']).trim() };
}

function runBuild(dataDir, outDir) {
  const result = spawnSync(process.execPath, [path.join(REPO, 'scripts', 'build_precomputed.js')], {
    cwd: REPO,
    env: { ...process.env, THEOCOMPASS_DATA_DIR: dataDir, THEOCOMPASS_OUT_DIR: outDir, THEOCOMPASS_EVAL_ONLY: '1' },
    encoding: 'utf8', maxBuffer: 100 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`builder failed (exit ${result.status})\n${result.stdout}\n${result.stderr}`);
  }
  const warnings = `${result.stdout}\n${result.stderr}`.split(/\r?\n/).filter(line => line.includes('build:precomputed:'));
  const manifest = JSON.parse(fs.readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
  return { dataVersion: manifest.dataVersion, warnings };
}
function prepareSide(root, label, files, policy) {
  const dataDir = path.join(root, `${label}-data`);
  const outDir = path.join(root, `${label}-out`);
  fs.mkdirSync(dataDir, { recursive: true });
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dataDir, name), content);
  let converted = 0;
  if (policy === 'apathetic') {
    const doctrinesPath = path.join(dataDir, DATA_FILES.doctrines);
    const transformed = applyBlankPolicyToTsv(fs.readFileSync(doctrinesPath, 'utf8'));
    fs.writeFileSync(doctrinesPath, transformed.text);
    converted = transformed.converted;
  }
  const build = runBuild(dataDir, outDir);
  return { dataDir, outDir, converted, build };
}
function fileJson(dir, name) { return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); }
function summarizeFamily(metrics) {
  const { nearest, ...summary } = metrics;
  return summary;
}
function buildFactorPolicyResult(policy, factors, oldFiles, newFiles, policyRoot, modes) {
  const combinations = factorCombinations(factors);
  const sides = combinations.map(combo => {
    const files = {};
    factors.forEach((factor, i) => {
      for (const key of factor.keys) {
        const name = DATA_FILES[key];
        files[name] = combo.levels[i] === 1 ? newFiles[name] : oldFiles[name];
      }
    });
    const side = prepareSide(path.join(policyRoot, `v${combo.code}`), 'variant', files, policy);
    return { ...combo, side };
  });
  const baseline = sides[0], candidate = sides[sides.length - 1];
  const result = {
    policy,
    converted: { old: baseline.side.converted, new: candidate.side.converted },
    builds: Object.fromEntries(sides.map(side => [side.code, side.side.build])),
    variantsMeta: sides.map(side => ({ code: side.code, levels: side.levels, dataVersion: side.side.build.dataVersion, warnings: side.side.build.warnings })),
    modes: {},
  };
  for (const mode of modes) {
    const perVariant = sides.map(side => {
      const snapshot = readSnapshotData(side.side.dataDir);
      const profiles = fileJson(side.side.outDir, 'denomination_profiles.json');
      const questionMeans = fileJson(side.side.outDir, 'question_mean_similarity.json');
      const matrix = parseMatrixCsv(path.join(side.side.outDir, `pairwise_overall_${mode}.csv`));
      const qids = qidsForMode(snapshot, mode);
      const maps = extractProfileMaps(profiles, mode, qids);
      const dims = Object.fromEntries(Object.entries(maps.dims).map(([dim, values]) => [dim, mean(Object.values(values))]));
      return {
        code: side.code, levels: side.levels, side,
        matrix, familyMap: maps.family,
        raw: computeRawStats(snapshot, mode),
        alignment: matrixSummary(matrix),
        profiles: {
          dims,
          certaintyMean: mean(Object.values(maps.certainty)),
          toleranceMean: mean(Object.values(maps.tolerance)),
          answeredSum: Object.values(maps.answered).reduce((sum, value) => sum + value, 0),
        },
        questions: questionMeans?.[mode] || {},
        qids,
      };
    });
    const base = perVariant[0];
    // Family labels changed together with alignment coherence (old labels came
    // from t-SNE clusters; new labels are a historical review). Evaluate all
    // variants under the candidate taxonomy for a like-for-like comparison, and
    // retain both alternatives in the JSON for taxonomy sensitivity.
    const candidateFamilyMap = perVariant[perVariant.length - 1].familyMap;
    const baselineFamilyMap = base.familyMap;
    for (const variant of perVariant) {
      variant.fam = familyMetrics(variant.matrix, candidateFamilyMap);
      variant.families = summarizeFamily(variant.fam);
      variant.familiesBaselineTaxonomy = summarizeFamily(familyMetrics(variant.matrix, baselineFamilyMap));
      variant.familiesOwnTaxonomy = summarizeFamily(familyMetrics(variant.matrix, variant.familyMap));
    }
    for (const variant of perVariant) {
      const oldNearest = base.fam.nearest, newNearest = variant.fam.nearest;
      const common = Object.keys(oldNearest).filter(id => newNearest[id]);
      variant.families.nearestTop1Retention = common.length ? common.filter(id => oldNearest[id] === newNearest[id]).length / common.length : null;
    }
    const byCode = getter => Object.fromEntries(perVariant.map(variant => [variant.code, getter(variant)]));
    const metricDefs = [
      { key: 'alignmentMean', label: 'Mean alignment', digits: 2, get: v => v.alignment.mean },
      { key: 'alignmentMedian', label: 'Median alignment', digits: 2, get: v => v.alignment.median },
      { key: 'alignmentSd', label: 'SD alignment', digits: 2, get: v => v.alignment.sd },
      { key: 'below50', label: 'Pairs below 50', digits: 0, get: v => v.alignment.below50 },
      { key: 'above75', label: 'Pairs above 75', digits: 0, get: v => v.alignment.above75 },
      { key: 'familyGap', label: 'Family within−between gap', digits: 2, get: v => v.families.gap },
      { key: 'sameFamilyTop1', label: 'Same-family top-1', digits: 1, percent: true, get: v => v.families.top1SameFamilyRate },
      { key: 'nearestRetention', label: 'Nearest top-1 retention', digits: 1, percent: true, get: v => v.families.nearestTop1Retention },
      { key: 'certaintyMean', label: 'Certainty mean', digits: 2, get: v => v.profiles.certaintyMean },
      { key: 'toleranceMean', label: 'Tolerance mean', digits: 2, get: v => v.profiles.toleranceMean },
    ];
    const effects = metricDefs.map(def => ({ key: def.key, label: def.label, digits: def.digits, percent: Boolean(def.percent), ...twoFactorEffects(byCode(def.get)) }));
    const questionEffects = base.qids.map(qid => {
      const fx = twoFactorEffects(byCode(v => v.questions[qid]));
      return fx ? { qid, ...fx } : null;
    }).filter(Boolean);
    const questionDominance = { first: 0, second: 0, tie: 0 };
    for (const fx of questionEffects) {
      const first = Math.abs(fx.firstAlone), second = Math.abs(fx.secondAlone);
      if (Math.abs(first - second) < 1e-9) questionDominance.tie++;
      else if (first > second) questionDominance.first++;
      else questionDominance.second++;
    }
    questionEffects.sort((a, b) => Math.max(Math.abs(b.firstAlone), Math.abs(b.secondAlone), Math.abs(b.interaction)) - Math.max(Math.abs(a.firstAlone), Math.abs(a.secondAlone), Math.abs(a.interaction)));
    const dimEffects = Object.keys(base.profiles.dims).map(dim => {
      const fx = twoFactorEffects(byCode(v => v.profiles.dims[dim]));
      return fx ? { dim, ...fx } : null;
    }).filter(Boolean).sort((a, b) => Math.max(Math.abs(b.firstAlone), Math.abs(b.secondAlone)) - Math.max(Math.abs(a.firstAlone), Math.abs(a.secondAlone)));
    result.modes[mode] = {
      qids: base.qids,
      familiesTaxonomy: 'candidate (historical) taxonomy, held fixed across variants',
      variants: perVariant.map(v => ({
        code: v.code, levels: v.levels,
        raw: { answers: v.raw.answers, fullBlanks: v.raw.fullBlanks, apatheticSilences: v.raw.apatheticSilences, hostileSilences: v.raw.hostileSilences, scoringRows: v.raw.scoring.rows },
        alignment: v.alignment,
        families: v.families,
        familiesBaselineTaxonomy: v.familiesBaselineTaxonomy,
        familiesOwnTaxonomy: v.familiesOwnTaxonomy,
        profiles: v.profiles,
        questions: v.questions,
      })),
      effects,
      questionDominance,
      questionEffects,
      dimEffects,
    };
  }
  return result;
}
function buildPolicyResult(policy, oldSide, newSide, modes, top) {
  const oldSnapshot = readSnapshotData(oldSide.dataDir);
  const newSnapshot = readSnapshotData(newSide.dataDir);
  const oldProfiles = fileJson(oldSide.outDir, 'denomination_profiles.json');
  const newProfiles = fileJson(newSide.outDir, 'denomination_profiles.json');
  const oldQuestionMeans = fileJson(oldSide.outDir, 'question_mean_similarity.json');
  const newQuestionMeans = fileJson(newSide.outDir, 'question_mean_similarity.json');
  const result = {
    policy,
    converted: { old: oldSide.converted, new: newSide.converted },
    builds: { old: oldSide.build, new: newSide.build },
    rawByMode: {}, modes: {},
  };
  for (const mode of modes) {
    result.rawByMode[mode] = diffSnapshots(oldSnapshot, newSnapshot, mode);
    const qids = qidsForMode(newSnapshot, mode);
    const oldMatrix = parseMatrixCsv(path.join(oldSide.outDir, `pairwise_overall_${mode}.csv`));
    const newMatrix = parseMatrixCsv(path.join(newSide.outDir, `pairwise_overall_${mode}.csv`));
    const alignment = compareMatrices(oldMatrix, newMatrix, top);
    const profileComparison = compareProfiles(oldProfiles, newProfiles, mode, qids);
    const familyById = profileComparison.family;
    const oldFamily = familyMetrics(oldMatrix, familyById);
    const newFamily = familyMetrics(newMatrix, familyById);
    const commonNearest = Object.keys(oldFamily.nearest).filter(id => newFamily.nearest[id]);
    const nearestTop1Retention = commonNearest.length
      ? commonNearest.filter(id => oldFamily.nearest[id] === newFamily.nearest[id]).length / commonNearest.length : null;
    const { family: _family, ...profilesWithoutMap } = profileComparison;
    result.modes[mode] = {
      alignment,
      questions: compareQuestionMeans(oldQuestionMeans, newQuestionMeans, mode, top),
      profiles: profilesWithoutMap,
      families: { old: summarizeFamily(oldFamily), new: summarizeFamily(newFamily), nearestTop1Retention },
    };
  }
  return result;
}

function buildParameterMixResult(policy, oldFiles, newFiles, policyRoot, modes) {
  const combinations = factorCombinations(MIX_FACTORS);
  const factorKeys = MIX_FACTORS.map(factor => factor.key);
  const sides = combinations.map(combo => {
    const levelsByName = Object.fromEntries(MIX_FACTORS.map((factor, i) => [factor.key, combo.levels[i]]));
    const mixed = mixParameterFiles(oldFiles, newFiles, levelsByName);
    const side = prepareSide(path.join(policyRoot, `v${combo.code}`), 'variant', mixed.files, policy);
    return { ...combo, levelsByName, side, mixStats: mixed.stats };
  });
  const baseline = sides[0], candidate = sides[sides.length - 1];
  const result = {
    policy,
    converted: { old: baseline.side.converted, new: candidate.side.converted },
    mixStats: baseline.mixStats,
    builds: Object.fromEntries(sides.map(side => [side.code, side.side.build])),
    variantsMeta: sides.map(side => ({ code: side.code, levels: side.levels, dataVersion: side.side.build.dataVersion, warnings: side.side.build.warnings })),
    modes: {},
  };
  for (const mode of modes) {
    const perVariant = sides.map(side => {
      const snapshot = readSnapshotData(side.side.dataDir);
      const profiles = fileJson(side.side.outDir, 'denomination_profiles.json');
      const questionMeans = fileJson(side.side.outDir, 'question_mean_similarity.json');
      const matrix = parseMatrixCsv(path.join(side.side.outDir, `pairwise_overall_${mode}.csv`));
      const qids = qidsForMode(snapshot, mode);
      const maps = extractProfileMaps(profiles, mode, qids);
      const dims = Object.fromEntries(Object.entries(maps.dims).map(([dim, values]) => [dim, mean(Object.values(values))]));
      return {
        code: side.code, levels: side.levels, side,
        matrix, familyMap: maps.family,
        raw: computeRawStats(snapshot, mode),
        alignment: matrixSummary(matrix),
        profiles: {
          dims,
          certaintyMean: mean(Object.values(maps.certainty)),
          toleranceMean: mean(Object.values(maps.tolerance)),
          answeredSum: Object.values(maps.answered).reduce((sum, value) => sum + value, 0),
        },
        questions: questionMeans?.[mode] || {},
        qids,
      };
    });
    const base = perVariant[0];
    const candidateFamilyMap = perVariant[perVariant.length - 1].familyMap;
    const baselineFamilyMap = base.familyMap;
    for (const variant of perVariant) {
      variant.fam = familyMetrics(variant.matrix, candidateFamilyMap);
      variant.families = summarizeFamily(variant.fam);
      variant.familiesBaselineTaxonomy = summarizeFamily(familyMetrics(variant.matrix, baselineFamilyMap));
      variant.familiesOwnTaxonomy = summarizeFamily(familyMetrics(variant.matrix, variant.familyMap));
    }
    for (const variant of perVariant) {
      const oldNearest = base.fam.nearest, newNearest = variant.fam.nearest;
      const common = Object.keys(oldNearest).filter(id => newNearest[id]);
      variant.families.nearestTop1Retention = common.length ? common.filter(id => oldNearest[id] === newNearest[id]).length / common.length : null;
    }
    const byCode = getter => Object.fromEntries(perVariant.map(variant => [variant.code, getter(variant)]));
    const metricDefs = [
      { key: 'alignmentMean', label: 'Mean alignment', digits: 2, get: v => v.alignment.mean },
      { key: 'alignmentMedian', label: 'Median alignment', digits: 2, get: v => v.alignment.median },
      { key: 'alignmentSd', label: 'SD alignment', digits: 2, get: v => v.alignment.sd },
      { key: 'below50', label: 'Pairs below 50', digits: 0, get: v => v.alignment.below50 },
      { key: 'above75', label: 'Pairs above 75', digits: 0, get: v => v.alignment.above75 },
      { key: 'familyGap', label: 'Family within−between gap', digits: 2, get: v => v.families.gap },
      { key: 'sameFamilyTop1', label: 'Same-family top-1', digits: 1, percent: true, get: v => v.families.top1SameFamilyRate },
      { key: 'nearestRetention', label: 'Nearest top-1 retention', digits: 1, percent: true, get: v => v.families.nearestTop1Retention },
      { key: 'certaintyMean', label: 'Certainty mean', digits: 2, get: v => v.profiles.certaintyMean },
      { key: 'toleranceMean', label: 'Tolerance mean', digits: 2, get: v => v.profiles.toleranceMean },
      { key: 'answeredSum', label: 'Answered cells', digits: 0, get: v => v.profiles.answeredSum },
    ];
    const effects = metricDefs.map(def => ({ key: def.key, label: def.label, digits: def.digits, percent: Boolean(def.percent), ...multiFactorEffects(factorKeys, byCode(def.get)) }));
    const questionEffects = base.qids.map(qid => {
      const fx = multiFactorEffects(factorKeys, byCode(v => v.questions[qid]));
      return fx ? {
        qid, baseline: fx.baseline, candidate: fx.candidate, totalDelta: fx.totalDelta,
        main: Object.fromEntries(fx.factors.map(factor => [factor.key, factor.mainEffect])),
        interactions: fx.interactions,
      } : null;
    }).filter(Boolean);
    const questionDominance = Object.fromEntries([...factorKeys, 'tie'].map(key => [key, 0]));
    for (const fx of questionEffects) {
      const ranked = factorKeys.map(key => [key, Math.abs(fx.main[key])]).sort((a, b) => b[1] - a[1]);
      if (Math.abs(ranked[0][1] - ranked[1][1]) < 1e-9) questionDominance.tie++;
      else questionDominance[ranked[0][0]]++;
    }
    questionEffects.sort((a, b) => Math.max(...factorKeys.map(key => Math.abs(b.main[key]))) - Math.max(...factorKeys.map(key => Math.abs(a.main[key]))));
    result.modes[mode] = {
      qids: base.qids,
      familiesTaxonomy: 'candidate (historical) taxonomy, held fixed across variants',
      variants: perVariant.map(v => ({
        code: v.code, levels: v.levels,
        raw: { answers: v.raw.answers, fullBlanks: v.raw.fullBlanks, apatheticSilences: v.raw.apatheticSilences, hostileSilences: v.raw.hostileSilences, scoringRows: v.raw.scoring.rows },
        alignment: v.alignment,
        families: v.families,
        familiesBaselineTaxonomy: v.familiesBaselineTaxonomy,
        familiesOwnTaxonomy: v.familiesOwnTaxonomy,
        profiles: v.profiles,
        questions: v.questions,
      })),
      effects,
      questionDominance,
      questionEffects,
    };
  }
  return result;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { process.stdout.write(HELP); return; }
  const modes = opts.mode === 'all' ? ['quick', 'standard', 'deep'] : [opts.mode];
  const policies = opts.blankPolicy === 'both' ? ['literal', 'apathetic'] : [opts.blankPolicy];
  const factorGroups = resolveFactorGroups(opts.factors);
  const baselineSha = resolveCommit(opts.baseline);
  const candidateSha = opts.candidate === 'worktree' ? git(['rev-parse', 'HEAD']).trim() : resolveCommit(opts.candidate);
  const oldFiles = readSnapshotFiles(opts.baseline).files;
  const newSnapshot = readSnapshotFiles(opts.candidate);
  const branch = opts.candidate === 'worktree' ? git(['branch', '--show-current']).trim() : null;
  const dataDirty = opts.candidate === 'worktree' ? git(['status', '--porcelain', '--', 'data']).trim().length > 0 : false;
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-data-eval-'));
  const answerIdsByMode = Object.fromEntries(modes.map(mode => [
    mode, compareAnswerIds(snapshotFromFiles(oldFiles), snapshotFromFiles(newSnapshot.files), mode),
  ]));
  const report = {
    meta: {
      generatedAt: new Date().toISOString(),
      baseline: { ref: opts.baseline, sha: baselineSha },
      candidate: { ref: opts.candidate, sha: candidateSha, branch, dataDirty },
      modes, engine: 'scripts/build_precomputed.js (current worktree, eval-only)',
    },
    answerIdsByMode,
  };
  try {
    let markdown;
    if (opts.mixParameters) {
      report.meta.mixFactors = MIX_FACTORS;
      report.parameterMix = { factors: MIX_FACTORS, policies: [] };
      for (const policy of policies) {
        const policyRoot = path.join(tempRoot, policy);
        fs.mkdirSync(policyRoot, { recursive: true });
        report.parameterMix.policies.push(buildParameterMixResult(policy, oldFiles, newSnapshot.files, policyRoot, modes));
      }
      markdown = formatParameterMixReport(report, opts.top);
    } else if (factorGroups) {
      report.meta.factors = factorGroups;
      report.factorial = { factors: factorGroups, policies: [] };
      for (const policy of policies) {
        const policyRoot = path.join(tempRoot, policy);
        fs.mkdirSync(policyRoot, { recursive: true });
        report.factorial.policies.push(buildFactorPolicyResult(policy, factorGroups, oldFiles, newSnapshot.files, policyRoot, modes));
      }
      markdown = formatFactorReport(report, opts.top);
    } else {
      report.policies = [];
      for (const policy of policies) {
        const policyRoot = path.join(tempRoot, policy);
        fs.mkdirSync(policyRoot, { recursive: true });
        const oldSide = prepareSide(policyRoot, 'old', oldFiles, policy);
        const newSide = prepareSide(policyRoot, 'new', newSnapshot.files, policy);
        report.policies.push(buildPolicyResult(policy, oldSide, newSide, modes, opts.top));
      }
      markdown = formatReport(report, opts.top);
    }
    if (opts.out) {
      const outDir = path.resolve(REPO, opts.out);
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'report.md'), markdown);
      fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
      process.stdout.write(`Wrote ${path.join(outDir, 'report.md')} and report.json\n`);
    } else {
      process.stdout.write(markdown);
    }
  } finally {
    if (opts.keep) process.stdout.write(`Temporary build kept at ${tempRoot}\n`);
    else fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try { main(); }
  catch (error) { console.error(`data evaluation failed: ${error.message}`); process.exit(1); }
}
module.exports = { parseArgs, formatReport };
