import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runExportPipeline, PIPELINE_STEPS, STEP_TIMEOUT_MS, resolveSeedPython } from '../lib/pipeline.js';

/** Temp workspace that looks like a checkout: the three pipeline scripts exist. */
async function makeWorkspace() {
  const dir = await mkdtemp(join(tmpdir(), 'tc-pipeline-'));
  await mkdir(join(dir, 'scripts'), { recursive: true });
  await writeFile(join(dir, 'scripts', 'export_masters.py'), '# stub\n', 'utf8');
  await writeFile(join(dir, 'scripts', 'build_precomputed.js'), '// stub\n', 'utf8');
  await writeFile(join(dir, 'scripts', 'generate_sql_seed.py'), '# stub\n', 'utf8');
  return dir;
}

test('pipeline defaults: three serial steps, masters export reads local D1 with --local', () => {
  assert.deepEqual(PIPELINE_STEPS.map((s) => s.name), ['masters:export', 'build:precomputed', 'generate:seed']);
  assert.ok(STEP_TIMEOUT_MS >= 60_000);
  assert.deepEqual(PIPELINE_STEPS[0].localArgs, ['--local']);
});

test('resolveSeedPython: explicit override wins, then a DSH runtime python with pandas, then python3', async () => {
  const home = await mkdtemp(join(tmpdir(), 'tc-dsh-home-'));
  try {
    const bin = join(home, 'dsh-runtimes', 'rt-a', 'dependencies', 'python', 'bin');
    await mkdir(bin, { recursive: true });
    const runtimePy = join(bin, 'python3');
    await writeFile(runtimePy, '#!/bin/sh\n', 'utf8');
    assert.equal(resolveSeedPython({ THEOCOMPASS_PYTHON: '/custom/py', DSH_HOME: home }, { hasPandas: () => false }), '/custom/py');
    assert.equal(resolveSeedPython({ DSH_HOME: home }, { hasPandas: (cmd) => cmd === runtimePy }), runtimePy);
    assert.equal(resolveSeedPython({ DSH_HOME: home }, { hasPandas: (cmd) => cmd === 'python3' }), 'python3');
    assert.equal(resolveSeedPython({ DSH_HOME: home }, { hasPandas: () => false }), 'python3');
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('runExportPipeline: runs steps in order, passes --local only to the masters export and always reads local when requested', async () => {
  const dir = await makeWorkspace();
  const calls = [];
  const run = async (command, args, opts) => {
    calls.push({ command, args, cwd: opts.cwd });
    return { exitCode: 0, durationMs: 12, tail: '' };
  };
  try {
    const result = await runExportPipeline(dir, { local: true, run, python: 'python3', changed: async () => [' M data/questions.csv'] });
    assert.equal(result.ok, true);
    assert.equal(result.local, true);
    assert.equal(result.skipped, undefined);
    assert.deepEqual(calls, [
      { command: 'python3', args: ['scripts/export_masters.py', '--local'], cwd: dir },
      { command: 'node', args: ['scripts/build_precomputed.js'], cwd: dir },
      { command: 'python3', args: ['scripts/generate_sql_seed.py'], cwd: dir },
    ]);
    assert.deepEqual(result.steps.map((s) => s.name), ['masters:export', 'build:precomputed', 'generate:seed']);
    assert.deepEqual(result.changed, [' M data/questions.csv']);
    assert.match(result.summary, /Exports regenerated \(local D1\)/);
    assert.match(result.summary, /masters:export: ok/);
    assert.match(result.summary, /Changed files:\n {2} M data\/questions\.csv/);

    calls.length = 0;
    const remote = await runExportPipeline(dir, { local: false, run, python: 'python3', changed: async () => [] });
    assert.equal(remote.ok, true);
    assert.deepEqual(calls[0], { command: 'python3', args: ['scripts/export_masters.py'], cwd: dir });
    assert.match(remote.summary, /Exports regenerated \(remote D1\)/);
    assert.match(remote.summary, /No tracked file changed\./);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('runExportPipeline: stops at the first failing step, keeps the output tail and runs nothing after it', async () => {
  const dir = await makeWorkspace();
  const calls = [];
  let n = 0;
  const run = async (command, args) => {
    calls.push(args[0]);
    n += 1;
    if (n === 2) return { exitCode: 1, durationMs: 40, tail: 'Error: D1 read failed' };
    return { exitCode: 0, durationMs: 15, tail: '' };
  };
  try {
    const result = await runExportPipeline(dir, { local: true, run, python: 'python3', changed: async () => ['should-not-be-used'] });
    assert.equal(result.ok, false);
    assert.deepEqual(calls, ['scripts/export_masters.py', 'scripts/build_precomputed.js']);
    assert.equal(result.steps.length, 2);
    assert.equal(result.steps[1].exitCode, 1);
    assert.equal(result.steps[1].tail, 'Error: D1 read failed');
    assert.equal(result.steps[1].name, 'build:precomputed');
    assert.deepEqual(result.changed, []);
    assert.match(result.summary, /Exports FAILED at step 2 of 3 \(build:precomputed\); later steps were not run\./);
    assert.match(result.summary, /Error: D1 read failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('runExportPipeline: a timed-out step is reported as failing with its reason', async () => {
  const dir = await makeWorkspace();
  const run = async () => ({ exitCode: 1, durationMs: 5000, tail: 'timeout tail', timedOut: true });
  try {
    const result = await runExportPipeline(dir, { local: false, run, python: 'python3' });
    assert.equal(result.ok, false);
    assert.equal(result.steps.length, 1);
    assert.equal(result.steps[0].timedOut, true);
    assert.match(result.summary, /timed out/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('runExportPipeline: a workspace without the pipeline scripts is skipped with a clear reason', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-pipeline-empty-'));
  let called = false;
  try {
    const result = await runExportPipeline(dir, { run: async () => { called = true; return { exitCode: 0, durationMs: 1, tail: '' }; } });
    assert.equal(result.ok, false);
    assert.equal(result.skipped, true);
    assert.equal(called, false);
    assert.deepEqual(result.steps, []);
    assert.match(result.reason, /scripts not found/);
    assert.match(result.summary, /Exports not refreshed: pipeline scripts not found/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('runExportPipeline: really spawns the scripts, forwards --local and reads the changed files via git status', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tc-pipeline-real-'));
  // Fake scripts that only record the arguments they were called with.
  await mkdir(join(dir, 'scripts'), { recursive: true });
  const p = (name) => join(dir, 'scripts', name);
  await writeFile(p('export_masters.py'), "import sys, pathlib\npathlib.Path('calls.txt').open('a').write('masters ' + ' '.join(sys.argv[1:]) + '\\n')\n", 'utf8');
  await writeFile(p('build_precomputed.js'), "require('fs').appendFileSync('calls.txt', 'precomputed\\n');\n", 'utf8');
  await writeFile(p('generate_sql_seed.py'), "open('calls.txt', 'a').write('seed\\n')\n", 'utf8');
  try {
    const result = await runExportPipeline(dir, { local: true, env: process.env });
    assert.equal(result.ok, true, result.summary);
    const calls = await readFile(join(dir, 'calls.txt'), 'utf8');
    assert.match(calls, /masters --local/);
    assert.match(calls, /precomputed/);
    assert.match(calls, /seed/);
    assert.deepEqual(result.changed, []);
    assert.match(result.summary, /No tracked file changed\./);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
