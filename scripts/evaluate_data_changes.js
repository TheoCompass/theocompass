#!/usr/bin/env node
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const {
  DATA_FILES, readSnapshotData, applyBlankPolicyToTsv, diffSnapshots, parseMatrixCsv,
  compareMatrices, compareQuestionMeans, compareProfiles, familyMetrics, qidsForMode,
} = require('./lib/data-eval.js');

const REPO = path.resolve(__dirname, '..');
const DEFAULT_BASELINE = 'main';
const HELP = `Usage: node scripts/evaluate_data_changes.js [options]

Compare a baseline data snapshot with a candidate snapshot using the current
data builder, in isolated temporary directories. Repository data/ and
precomputed/ are never modified.

Options:
  --baseline <git-ref>       Baseline commit (default: ${DEFAULT_BASELINE})
  --candidate <git-ref>      Candidate ref, or "worktree" (default: worktree)
  --mode <name>              quick, standard, deep, or all (default: quick)
  --blank-policy <name>      literal, apathetic, or both (default: literal)
                             apathetic treats every fully blank TSV cell
                             (answer, certainty, tolerance all empty) as an
                             explicit apathetic silence: Not Sure / Discerning
  --out <dir>                Write report.md and report.json there; otherwise
                             print the Markdown report to stdout
  --top <n>                  Number of movers/questions to list (default: 8)
  --keep                     Keep the temporary build directory
  --help                     Show this help

Examples:
  npm run data:evaluate -- --baseline main --mode quick
  npm run data:evaluate -- --baseline main --blank-policy both --out output/data-eval/latest
`;

function parseArgs(argv) {
  const opts = { baseline: DEFAULT_BASELINE, candidate: 'worktree', mode: 'quick', blankPolicy: 'literal', out: null, top: 8, keep: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new Error(`${arg} requires a value`);
      return argv[++i];
    };
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--keep') opts.keep = true;
    else if (arg === '--baseline') opts.baseline = value();
    else if (arg === '--candidate') opts.candidate = value();
    else if (arg === '--mode') opts.mode = value();
    else if (arg === '--blank-policy') opts.blankPolicy = value();
    else if (arg === '--out') opts.out = value();
    else if (arg === '--top') { opts.top = Number(value()); if (!Number.isInteger(opts.top) || opts.top < 1) throw new Error('--top must be a positive integer'); }
    else throw new Error(`unknown option: ${arg}`);
  }
  if (!['literal', 'apathetic', 'both'].includes(opts.blankPolicy)) throw new Error('--blank-policy must be literal, apathetic, or both');
  if (!['quick', 'standard', 'deep', 'all'].includes(opts.mode)) throw new Error('--mode must be quick, standard, deep, or all');
  return opts;
}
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

function fmt(value, digits = 2) {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(digits);
  return String(value);
}
function signed(value, digits = 2) { return value === null || value === undefined ? '—' : `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`; }
function pct(value, digits = 1) { return value === null || value === undefined ? '—' : `${(value * 100).toFixed(digits)}%`; }
function row(label, oldValue, newValue, digits = 0) {
  const change = typeof oldValue === 'number' && typeof newValue === 'number' ? newValue - oldValue : null;
  return `| ${label} | ${fmt(oldValue, digits)} | ${fmt(newValue, digits)} | ${change === null ? '—' : (digits === 0 ? signed(change, 0) : signed(change, digits))} |`;
}
function table(headers, rows) { return [`| ${headers.join(' | ')} |`, `| ${headers.map(() => '---').join(' | ')} |`, ...rows].join('\n'); }
function formatReport(report, top) {
  const lines = ['# TheoCompass data evaluation', ''];
  lines.push(`- Generated: ${report.meta.generatedAt}`);
  lines.push(`- Baseline: \`${report.meta.baseline.ref}\` @ \`${report.meta.baseline.sha.slice(0, 10)}\``);
  lines.push(`- Candidate: \`${report.meta.candidate.ref}\` @ \`${report.meta.candidate.sha.slice(0, 10)}\`${report.meta.candidate.branch ? ` (branch \`${report.meta.candidate.branch}\`)` : ''}${report.meta.candidate.dataDirty ? ' — uncommitted data changes' : ''}`);
  lines.push(`- Modes: ${report.meta.modes.join(', ')}`);
  lines.push('- Engine: current working-tree `scripts/build_precomputed.js` in eval-only mode');
  lines.push(`- Policies: ${report.policies.map(p => p.policy).join(', ')}`, '');
  if (report.policies.length > 1) {
    lines.push('## Blank-policy check', '');
    for (const mode of report.meta.modes) {
      const literal = report.policies.find(p => p.policy === 'literal')?.modes[mode];
      const apathetic = report.policies.find(p => p.policy === 'apathetic')?.modes[mode];
      if (!literal || !apathetic) continue;
      const strip = profiles => ({ certainty: profiles.certainty, tolerance: profiles.tolerance, dims: profiles.dims });
      const alignmentSame = JSON.stringify(literal.alignment) === JSON.stringify(apathetic.alignment);
      const scoresSame = JSON.stringify(strip(literal.profiles)) === JSON.stringify(strip(apathetic.profiles));
      lines.push(`- ${mode}: alignment ${alignmentSame ? 'identical' : 'differs'} between literal and apathetic; certainty/tolerance/dimension scores ${scoresSame ? 'identical' : 'differ'}. Profile answered cells: baseline literal ${fmt(literal.profiles.answered.oldSum, 0)} / apathetic ${fmt(apathetic.profiles.answered.oldSum, 0)}; candidate literal ${fmt(literal.profiles.answered.newSum, 0)} / apathetic ${fmt(apathetic.profiles.answered.newSum, 0)}.`);
    }
    lines.push('');
  }
  for (const p of report.policies) {
    lines.push(`## Blank policy: ${p.policy}`, '');
    lines.push(`- Build data versions: baseline \`${p.builds.old.dataVersion}\`, candidate \`${p.builds.new.dataVersion}\``);
    lines.push(`- Build warnings: baseline ${p.builds.old.warnings.length}, candidate ${p.builds.new.warnings.length}`);
    if (p.builds.old.warnings.length) lines.push(`  - Baseline: ${p.builds.old.warnings.slice(0, 5).join('; ')}`);
    if (p.builds.new.warnings.length) lines.push(`  - Candidate: ${p.builds.new.warnings.slice(0, 5).join('; ')}`);
    lines.push(`- Fully blank cells converted to apathetic silence (all questions in TSV): baseline ${p.converted.old}, candidate ${p.converted.new}`, '');
    for (const [mode, data] of Object.entries(p.modes)) {
      const raw = p.rawByMode[mode], a = data.alignment, fam = data.families;
      lines.push(`### Mode: ${mode}`, '', '#### Raw data', '');
      lines.push(table(['Metric', 'Baseline', 'Candidate', 'Change'], [
        row('Answer cells', raw.old.answers, raw.new.answers),
        row('Fully blank cells', raw.old.fullBlanks, raw.new.fullBlanks),
        row('Apathetic silences', raw.old.apatheticSilences, raw.new.apatheticSilences),
        row('Hostile silences', raw.old.hostileSilences, raw.new.hostileSilences),
        row('Invalid labelled blanks', raw.old.invalidLabeledBlanks, raw.new.invalidLabeledBlanks),
        row('Answers missing certainty', raw.old.answersMissingCertainty, raw.new.answersMissingCertainty),
        row('Answers missing tolerance', raw.old.answersMissingTolerance, raw.new.answersMissingTolerance),
        row('Hidden weights > 0', raw.old.hidden.nonzeroWeights, raw.new.hidden.nonzeroWeights),
        row('Hidden weight sum', raw.old.hidden.totalWeight, raw.new.hidden.totalWeight, 1),
        row('Scoring rows (mode questions, by Answer_ID)', raw.old.scoring.rows, raw.new.scoring.rows),
      ]));
      const d = raw.diff;
      lines.push(`- Compared ${fmt(d.cellsCompared, 0)} denom×question cells; ${fmt(d.changedCells, 0)} changed (answer ${fmt(d.changedAnswer, 0)}, certainty ${fmt(d.changedCertainty, 0)}, tolerance ${fmt(d.changedTolerance, 0)}).`);
      const transitions = Object.entries(d.transitions).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k}: ${v}`).join('; ');
      if (transitions) lines.push(`- State transitions: ${transitions}.`);
      lines.push(`- Hidden weights: ${d.hiddenChangedCells} changed cells across ${d.hiddenQuestionsChanged} questions.`);
      lines.push(`- Scoring matrix by Answer_ID: ${d.scoringCommonRows} common rows, +${d.scoringAddedRows}/−${d.scoringRemovedRows} IDs, ${d.scoringAxisChangedCells} axis cells changed on common rows (answer text ${d.scoringAnswerTextChanged}, description ${d.scoringDescriptionChanged}, theological label ${d.scoringLabelChanged}).`, '');
      lines.push('#### Alignment', '');
      lines.push(table(['Metric', 'Baseline', 'Candidate'], [
        `| Mean | ${fmt(a.old.mean, 2)} | ${fmt(a.new.mean, 2)} |`,
        `| Median | ${fmt(a.old.median, 2)} | ${fmt(a.new.median, 2)} |`,
        `| SD | ${fmt(a.old.sd, 2)} | ${fmt(a.new.sd, 2)} |`,
        `| Min | ${fmt(a.old.min, 2)} | ${fmt(a.new.min, 2)} |`,
        `| Max | ${fmt(a.old.max, 2)} | ${fmt(a.new.max, 2)} |`,
        `| P05 | ${fmt(a.old.p05, 2)} | ${fmt(a.new.p05, 2)} |`,
        `| P95 | ${fmt(a.old.p95, 2)} | ${fmt(a.new.p95, 2)} |`,
        `| Pairs below 50 | ${fmt(a.below50.old, 0)} | ${fmt(a.below50.new, 0)} |`,
        `| Pairs above 75 | ${fmt(a.above75.old, 0)} | ${fmt(a.above75.new, 0)} |`,
        `| Pairs above 90 | ${fmt(a.above90.old, 0)} | ${fmt(a.above90.new, 0)} |`,
      ]));
      const delta = a.delta;
      lines.push(`- Compared ${fmt(a.pairCount, 0)} pairs across ${fmt(a.idsCompared, 0)} denominations. Delta (new − old): mean ${signed(delta.mean)}, median ${signed(delta.median)}, SD ${fmt(delta.sd)}, range ${signed(delta.min)}…${signed(delta.max)}; ${fmt(delta.up, 0)} up, ${fmt(delta.down, 0)} down; Pearson r ${fmt(a.pearson, 3)}.`);
      lines.push(`- Threshold crossings: below 50 old→new ${fmt(a.crossesBelow50.oldToNew, 0)}, new→old ${fmt(a.crossesBelow50.newToOld, 0)}.`, '');
      lines.push('Largest pair movements:', '', table(['Pair', 'Old', 'New', 'Δ'], [
        ...a.movers.up.map(m => `| ${m.a} — ${m.b} | ${fmt(m.old)} | ${fmt(m.new)} | ${signed(m.delta)} |`),
        ...a.movers.down.map(m => `| ${m.a} — ${m.b} | ${fmt(m.old)} | ${fmt(m.new)} | ${signed(m.delta)} |`),
      ]), '');
      lines.push('Largest denomination mean movements:', '', table(['Denomination', 'Old mean', 'New mean', 'Δ', 'Rank old→new'], a.byDenom.slice(0, top).map(dm =>
        `| ${dm.id} | ${fmt(dm.oldMean)} | ${fmt(dm.newMean)} | ${signed(dm.delta)} | ${dm.rankOld}→${dm.rankNew} |`)), '');
      lines.push('Most changed question means (incl. diagonal pairs):', '', table(['Question', 'Old', 'New', 'Δ'], [
        ...data.questions.mostIncreased.slice(0, Math.min(5, top)).map(q => `| ${q.qid} | ${fmt(q.old)} | ${fmt(q.new)} | ${signed(q.delta)} |`),
        ...data.questions.mostDecreased.slice(0, Math.min(5, top)).map(q => `| ${q.qid} | ${fmt(q.old)} | ${fmt(q.new)} | ${signed(q.delta)} |`),
      ]), '');
      const prof = data.profiles;
      lines.push(`Profile coverage/scores: answered cells total ${fmt(prof.answered.oldSum, 0)} → ${fmt(prof.answered.newSum, 0)} (Δ ${signed(prof.answered.sumDelta, 0)}); certainty mean ${fmt(prof.certainty.oldMean)} → ${fmt(prof.certainty.newMean)} (Δ ${signed(prof.certainty.meanDelta)}, mean |Δ| ${fmt(prof.certainty.meanAbsDelta)}); tolerance mean ${fmt(prof.tolerance.oldMean)} → ${fmt(prof.tolerance.newMean)} (Δ ${signed(prof.tolerance.meanDelta)}, mean |Δ| ${fmt(prof.tolerance.meanAbsDelta)}).`, '');
      lines.push('Dimension coordinate shifts:', '', table(['Dimension', 'Old mean', 'New mean', 'Mean Δ', 'Mean |Δ|'], prof.dims.map(dm =>
        `| ${dm.dim} | ${fmt(dm.oldMean)} | ${fmt(dm.newMean)} | ${signed(dm.meanDelta)} | ${fmt(dm.meanAbsDelta)} |`)), '');
      lines.push(`Family separation (candidate taxonomy): same-family top-1 ${pct(fam.old.top1SameFamilyRate)} → ${pct(fam.new.top1SameFamilyRate)}; top-5 share ${pct(fam.old.top5SameFamilyShare)} → ${pct(fam.new.top5SameFamilyShare)}; within−between gap ${fmt(fam.old.gap)} → ${fmt(fam.new.gap)}; nearest-neighbor top-1 retention ${pct(fam.nearestTop1Retention)}.`, '');
    }
  }
  return lines.join('\n') + '\n';
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { process.stdout.write(HELP); return; }
  const modes = opts.mode === 'all' ? ['quick', 'standard', 'deep'] : [opts.mode];
  const policies = opts.blankPolicy === 'both' ? ['literal', 'apathetic'] : [opts.blankPolicy];
  const baselineSha = resolveCommit(opts.baseline);
  const candidateSha = opts.candidate === 'worktree' ? git(['rev-parse', 'HEAD']).trim() : resolveCommit(opts.candidate);
  const oldFiles = readSnapshotFiles(opts.baseline).files;
  const newSnapshot = readSnapshotFiles(opts.candidate);
  const branch = opts.candidate === 'worktree' ? git(['branch', '--show-current']).trim() : null;
  const dataDirty = opts.candidate === 'worktree' ? git(['status', '--porcelain', '--', 'data']).trim().length > 0 : false;
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-data-eval-'));
  const report = {
    meta: {
      generatedAt: new Date().toISOString(),
      baseline: { ref: opts.baseline, sha: baselineSha },
      candidate: { ref: opts.candidate, sha: candidateSha, branch, dataDirty },
      modes, engine: 'scripts/build_precomputed.js (current worktree, eval-only)',
    },
    policies: [],
  };
  try {
    for (const policy of policies) {
      const policyRoot = path.join(tempRoot, policy);
      fs.mkdirSync(policyRoot, { recursive: true });
      const oldSide = prepareSide(policyRoot, 'old', oldFiles, policy);
      const newSide = prepareSide(policyRoot, 'new', newSnapshot.files, policy);
      report.policies.push(buildPolicyResult(policy, oldSide, newSide, modes, opts.top));
    }
    const markdown = formatReport(report, opts.top);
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
