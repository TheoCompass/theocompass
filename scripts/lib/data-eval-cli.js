'use strict';
const { DATA_FILES } = require('./data-eval.js');

const DEFAULT_BASELINE = 'main';
const MIX_FACTORS = [
  { key: 'answer', label: 'Answer text + scoring matrix' },
  { key: 'certainty', label: 'Certainty' },
  { key: 'tolerance', label: 'Tolerance' },
  { key: 'hidden', label: 'Hidden dimensions' },
];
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
  --factor <name=keys>       Run a 2x2 factor ablation instead of a direct diff.
                             Repeat exactly twice; <keys> is a comma-separated
                             list of data-file keys (doctrines, families, hidden,
                             questions, sequences, scoring). The two factors must
                             partition all six keys, e.g.
                             --factor denomination=doctrines,scoring,questions,sequences,families
                             --factor hidden=hidden
                             0 = baseline files, 1 = candidate files.
  --mix-parameters           Run a 2^4 full-factor comparison instead of a
                             direct diff. It mixes baseline/candidate values for
                             answer text + scoring matrix, certainty, tolerance
                             and hidden-dimension weights (16 variants).
                             Certainty/tolerance are swapped only on cells
                             answered in both snapshots; other cells follow the
                             answer source as a coherent unit.
  --keep                     Keep the temporary build directory
  --help                     Show this help

Examples:
  npm run data:evaluate -- --baseline main --mode quick
  npm run data:evaluate -- --baseline main --blank-policy both --out output/data-eval/latest
  npm run data:evaluate -- --baseline main --mode quick --factor denomination=doctrines,scoring,questions,sequences,families --factor hidden=hidden --out output/data-eval/factorial
  npm run data:evaluate -- --baseline main --mode quick --mix-parameters --out output/data-eval/parameter-mix
`;

function parseArgs(argv) {
  const opts = { baseline: DEFAULT_BASELINE, candidate: 'worktree', mode: 'quick', blankPolicy: 'literal', out: null, top: 8, keep: false, help: false, factors: [], mixParameters: false };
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
    else if (arg === '--factor') opts.factors.push(value());
    else if (arg === '--mix-parameters') opts.mixParameters = true;
    else throw new Error(`unknown option: ${arg}`);
  }
  if (!['literal', 'apathetic', 'both'].includes(opts.blankPolicy)) throw new Error('--blank-policy must be literal, apathetic, or both');
  if (!['quick', 'standard', 'deep', 'all'].includes(opts.mode)) throw new Error('--mode must be quick, standard, deep, or all');
  if (opts.mixParameters && opts.factors.length) throw new Error('--mix-parameters cannot be combined with --factor');
  return opts;
}
function resolveFactorGroups(rawFactors) {
  if (!rawFactors.length) return null;
  if (rawFactors.length !== 2) throw new Error('--factor must be supplied exactly twice for a 2x2 ablation');
  const seenKeys = new Set(), seenLabels = new Set();
  const groups = rawFactors.map(spec => {
    const at = spec.indexOf('=');
    if (at <= 0) throw new Error(`--factor must look like name=key1,key2: ${spec}`);
    const label = spec.slice(0, at).trim();
    if (!/^[a-z][a-z0-9_-]*$/i.test(label)) throw new Error(`invalid factor name: ${label}`);
    if (seenLabels.has(label.toLowerCase())) throw new Error(`duplicate factor name: ${label}`);
    seenLabels.add(label.toLowerCase());
    const keys = spec.slice(at + 1).split(',').map(key => key.trim()).filter(Boolean);
    if (!keys.length) throw new Error(`factor ${label} has no data-file keys`);
    for (const key of keys) {
      if (!Object.hasOwn(DATA_FILES, key)) throw new Error(`unknown data-file key in factor ${label}: ${key} (choose from ${Object.keys(DATA_FILES).join(', ')})`);
      if (seenKeys.has(key)) throw new Error(`data-file key assigned to more than one factor: ${key}`);
      seenKeys.add(key);
    }
    return { label, keys };
  });
  const missing = Object.keys(DATA_FILES).filter(key => !seenKeys.has(key));
  if (missing.length) throw new Error(`factor groups must cover every data file; missing: ${missing.join(', ')}`);
  return groups;
}

module.exports = { DEFAULT_BASELINE, MIX_FACTORS, HELP, parseArgs, resolveFactorGroups };
