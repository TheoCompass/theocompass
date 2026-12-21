/**
 * One-command export/regen after approved data changes.
 *
 * The pipeline is the documented chain from the admin API's D1 tables back to
 * the repository and its derived artifacts:
 *   1. scripts/export_masters.py   (D1 -> data/* masters, validated)
 *   2. scripts/build_precomputed.js (masters -> precomputed/denomination_profiles.json)
 *   3. scripts/generate_sql_seed.py (masters -> theocompass-api/seed.sql)
 *
 * It never deploys or syncs remote D1/KV; that stays an explicit step. When the
 * admin API base is loopback the export reads the local D1 (`--local`), the
 * same database wrangler dev serves; otherwise it reads the remote one.
 *
 * @module theocompass-authoring/pipeline
 */
import { execFile, execFileSync } from 'node:child_process';
import { constants, existsSync, readdirSync } from 'node:fs';
import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Default per-step timeout (ms) — wrangler D1 reads can be slow on remote. */
export const STEP_TIMEOUT_MS = 240_000;

/** Output tail kept on a failing step (characters). */
export const TAIL_CHARS = 1500;

/** Pipeline steps, in order. `localArgs` is appended when reading the local D1. */
export const PIPELINE_STEPS = Object.freeze([
  { name: 'masters:export', command: 'python3', args: ['scripts/export_masters.py'], localArgs: ['--local'] },
  { name: 'build:precomputed', command: 'node', args: ['scripts/build_precomputed.js'] },
  { name: 'generate:seed', command: 'python3', args: ['scripts/generate_sql_seed.py'] },
]);

/**
 * Probe whether a Python interpreter can import pandas (needed by generate_sql_seed.py).
 * @param {string} command
 */
function pythonHasPandas(command) {
  try {
    execFileSync(command, ['-c', 'import pandas'], { stdio: 'ignore', timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Pick the interpreter for scripts/generate_sql_seed.py, which needs pandas.
 * Order: explicit THEOCOMPASS_PYTHON, the DSH runtime's bundled Python(s), then
 * python3 on PATH. Falls back to 'python3' so a failure tail still names the
 * original problem instead of hiding it behind a missing override.
 * @param {NodeJS.ProcessEnv} [env]
 * @param {{hasPandas?: (command: string) => boolean}} [options]
 * @returns {string}
 */
export function resolveSeedPython(env = process.env, { hasPandas = pythonHasPandas } = {}) {
  const explicit = String(env.THEOCOMPASS_PYTHON ?? '').trim();
  if (explicit !== '') return explicit;
  const candidates = [];
  const dshHome = String(env.DSH_HOME ?? '').trim() || join(env.HOME ?? homedir(), '.dsh');
  const runtimes = join(dshHome, 'dsh-runtimes');
  try {
    for (const name of readdirSync(runtimes).sort()) {
      candidates.push(join(runtimes, name, 'dependencies', 'python', 'bin', 'python3'));
    }
  } catch {
    // no DSH runtime directory — probe the PATH interpreter below
  }
  candidates.push('python3');
  for (const candidate of candidates) {
    if (candidate !== 'python3' && !existsSync(candidate)) continue;
    if (hasPandas(candidate)) return candidate;
  }
  return 'python3';
}

/**
 * Spawn one step and capture exit code + tail of output.
 * @param {string} command
 * @param {string[]} args
 * @param {{cwd: string, env: NodeJS.ProcessEnv, timeoutMs: number}} opts
 */
function runStep(command, args, { cwd, env, timeoutMs }) {
  return new Promise((resolve) => {
    const started = Date.now();
    execFile(
      command,
      args,
      { cwd, env, timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' },
      (error, stdout, stderr) => {
        const out = `${stdout ?? ''}\n${stderr ?? ''}`.trim();
        const tail = out.length > TAIL_CHARS ? out.slice(out.length - TAIL_CHARS) : out;
        resolve({
          exitCode: error === null ? 0 : typeof error.code === 'number' ? error.code : 1,
          durationMs: Date.now() - started,
          tail,
          ...(error !== null && error.killed === true ? { timedOut: true } : {}),
        });
      },
    );
  });
}

/**
 * Run the pipeline serially in `cwd`.
 * @param {string} cwd Workspace root.
 * @param {{local?: boolean, env?: NodeJS.ProcessEnv, steps?: typeof PIPELINE_STEPS, run?: typeof runStep, timeoutMs?: number, changed?: (cwd: string) => Promise<string[]>, python?: string}} [options]
 * @returns {Promise<{ok: boolean, local: boolean, steps: Array<{name: string, command: string, exitCode: number, durationMs: number, summary: string, tail?: string}>, changed: string[], reason?: string, summary: string}>}
 */
export async function runExportPipeline(cwd, options = {}) {
  const { local = false, env = process.env, steps = PIPELINE_STEPS, run = runStep, timeoutMs = STEP_TIMEOUT_MS, changed = changedPaths, python } = options;
  try {
    await access(join(cwd, steps[0].args[0]), constants.R_OK);
  } catch {
    return {
      ok: false,
      local,
      skipped: true,
      reason: `pipeline scripts not found in ${cwd} (expected ${steps[0].args[0]})`,
      steps: [],
      changed: [],
      summary: `Exports not refreshed: pipeline scripts not found in the workspace (${steps[0].args[0]}).`,
    };
  }
  const results = [];
  let failureIndex = -1;
  const seedPython = steps.some((step) => step.name === 'generate:seed') ? python ?? resolveSeedPython(env) : null;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const args = local && Array.isArray(step.localArgs) ? [...step.args, ...step.localArgs] : [...step.args];
    const command = step.name === 'generate:seed' ? seedPython : step.command;
    const outcome = await run(command, args, { cwd, env, timeoutMs });
    const entry = {
      name: step.name,
      command: `${command} ${args.join(' ')}`,
      exitCode: outcome.exitCode,
      durationMs: outcome.durationMs,
    };
    if (outcome.timedOut === true) entry.timedOut = true;
    if (outcome.exitCode !== 0) {
      entry.tail = outcome.tail ?? '';
      results.push(entry);
      failureIndex = i;
      break;
    }
    results.push(entry);
  }
  const ok = failureIndex < 0;
  const changedList = ok ? await changed(cwd).catch(() => []) : [];
  const lines = results.map((s) => `- ${s.name}: ${s.exitCode === 0 ? 'ok' : `FAILED (exit ${s.exitCode}${s.timedOut ? ', timed out' : ''})`} in ${(s.durationMs / 1000).toFixed(1)}s`);
  const summary = ok
    ? `Exports regenerated (${local ? 'local' : 'remote'} D1).\n${lines.join('\n')}` +
      (changedList.length > 0 ? `\nChanged files:\n${changedList.map((l) => `  ${l}`).join('\n')}` : '\nNo tracked file changed.')
    : `Exports FAILED at step ${results.length} of ${steps.length} (${steps[failureIndex].name}); later steps were not run.\n${lines.join('\n')}\n${results[results.length - 1].tail ?? ''}`;
  return { ok, local, steps: results, changed: changedList, summary };
}

/**
 * Tracked/untracked changes in the files the pipeline writes.
 * @param {string} cwd Workspace root.
 * @returns {Promise<string[]>}
 */
async function changedPaths(cwd) {
  const { stdout } = await new Promise((resolve, reject) => {
    execFile('git', ['status', '--short', '--', 'data', 'precomputed', 'theocompass-api/seed.sql', 'theocompass-api/reset.sql'], { cwd, encoding: 'utf8', timeout: 30_000 }, (error, out) => {
      if (error) reject(error);
      else resolve({ stdout: out });
    });
  });
  return String(stdout)
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line !== '');
}
