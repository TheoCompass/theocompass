import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ROOT,
  openDb,
  scopeQuestions,
  resolveTargets,
  parsePack,
} from './onepass-db.mjs';
import { rowToProposals, existingCitationProposals } from './onepass-proposals.mjs';
import { validateReply } from './onepass-validate.mjs';
async function loadTools() {
  const mod = await import(pathToFileURL(join(ROOT, 'plugins/theocompass-authoring/index.js')).href);
  const tools = new Map();
  mod.apply({ tools: { register(t) { tools.set(t.name, t); } } }, {});
  return tools;
}
export async function save(ids, scope, replyFiles, dryRun) {
  const db = openDb();
  const questions = scopeQuestions(db, scope);
  const qById = new Map(questions.map((q) => [q.id, q]));
  let reply = {};
  for (const f of replyFiles) {
    const txt = readFileSync(f, 'utf8').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    const obj = JSON.parse(txt);
    reply = { ...reply, ...obj };
  }
  const mode = process.env.ONEPASS_MODE || 'rework';
  const targets = {};
  for (const id of ids) targets[id] = resolveTargets(db, id, scope, mode, questions, (qid) => qById.has(qid));
  const packs = {};
  for (const id of ids) {
    const pack = parsePack(id);
    if (pack) packs[id] = pack.parsed;
  }
  const v = validateReply(reply, ids, targets, qById, scope, packs);
  if (!v.ok) {
    console.error('INVALID reply:\n- ' + v.errors.join('\n- '));
    process.exitCode = 1;
    return;
  }
  const tools = await loadTools();
  const exec = { agent: { session: { header: { cwd: ROOT } } } };
  const outDir = join(ROOT, '.theocompass/onepass');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `reply-${ids.join('_')}.json`), JSON.stringify(reply, null, 2));
  console.log(`Validated ${ids.length} denomination(s): ${ids.map((id) => `${id}=${v.parsed[id].length}`).join(', ')} rows`);
  for (const id of ids) {
    const rows = v.parsed[id];
    let silent = 0;
    const proposals = [];
    for (const row of rows) {
      if (row.opts.length === 0) silent++;
      proposals.push(...rowToProposals(row, qById.get(row.qid)));
    }
    proposals.push(...existingCitationProposals(db, id, questions, new Set(rows.map((r) => r.qid))));
    const inferredRows = rows.filter((r) => r.inference).length;
    const sourcedRows = rows.length - silent - inferredRows;
    console.log(`\n${id}: ${rows.length} rows — ${sourcedRows} sourced stance(s), ${inferredRows} inferred stance(s), ${silent} justified silence(s)`);
    if (dryRun) continue;
    try {
      await tools.get('tc_authoring_context').execute({ phase: 'denomination-data', id, scope, refresh: true }, exec);
      const res = await tools.get('tc_authoring_checklist_save').execute(
        { taskKey: `denomination-data:${scope}:${id}`, proposals },
        exec,
      );
      console.log(res.summary.split('\n').slice(0, 3).join('\n'));
      if (res.warnings?.length) console.log(`warnings: ${res.warnings.length}`);
    } catch (err) {
      console.error(`SAVE FAILED for ${id}: ${err.message}`);
      process.exitCode = 1;
    }
  }
}
