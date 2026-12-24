import { execFile, execFileSync } from 'node:child_process';
import { constants, existsSync, readdirSync } from 'node:fs';
import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
export const STEP_TIMEOUT_MS = 240_000;
export const TAIL_CHARS = 1500;
export const PIPELINE_STEPS = Object.freeze([
  { name: 'masters:export', command: 'python3', args: ['scripts/export_masters.py'], localArgs: ['--local'] },
  { name: 'build:precomputed', command: 'node', args: ['scripts/build_precomputed.js'] },
  { name: 'generate:seed', command: 'python3', args: ['scripts/generate_sql_seed.py'] },
]);
function pythonHasPandas(command) {
  try {
    execFileSync(command, ['-c', 'import pandas'], { stdio: 'ignore', timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}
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
  }
  candidates.push('python3');
  for (const candidate of candidates) {
    if (candidate !== 'python3' && !existsSync(candidate)) continue;
    if (hasPandas(candidate)) return candidate;
  }
  return 'python3';
}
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
