#!/usr/bin/env node
/**
 * onepass.mjs — the lean authoring workflow.
 *
 * The multi-step workflow pays the harness prefix (~84K cached tokens) once, then
 * the brief (~20K), per-excerpt reads (~15-40K) and save-retry turns for EVERY
 * denomination. One-pass amortises the prefix across a whole batch: build ONE
 * compact prompt (shared question bank + per-denomination context), have one
 * tool-less subagent reply with ONE JSON object, then deterministically turn it
 * into the same sparse proposals the plugin already checks and applies:
 *
 *   node scripts/onepass.mjs prompt --ids DENOM_004,DENOM_009 --scope quick [--mode rework|inferred|full] [--out prompt.txt]
 *   node scripts/onepass.mjs save   --ids DENOM_004,DENOM_009 --scope quick --mode rework|inferred|full --proposals reply.json [--dry-run]
 *
 * Modes
 *   rework (default)  every quick-scope answer that is a silence whose citation is
 *                     solely an inferred "No attestation" note (the lazy-silence
 *                     pattern) — re-derive the most probable stance from context.
 *   inferred          every in-scope row that already carries an inferred citation —
 *                     re-author it with a specific WHY explanation and a calibrated
 *                     inference certainty (Not Sure / Leaning / Pretty Sure).
 *   full              every in-scope question of the denomination (fresh review).
 *
 * Never neutral: a probable inferred stance is always preferred to silence; silence
 * is only proposed when it is itself the most probable stance. Silence (blank
 * answer) and inference (a chosen stance with an inferred basis) are distinct:
 * an inference is never labelled "silence". Certainty of an inferred stance is
 * Not Sure, Leaning or Pretty Sure depending on how strongly the body's known
 * beliefs and practices support it — never Certain.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const D1_DIR = join(ROOT, 'theocompass-api/.wrangler/state/v3/d1/miniflare-D1DatabaseObject');
const PACK_DIR = join(ROOT, 'docs/evidence-packs');

export const CERT = { N: 'Not Sure', L: 'Leaning', P: 'Pretty Sure', C: 'Certain' };
export const TOL = {
  S: 'Salvation issue',
  O: 'Opposed',
  D: 'Discerning',
  H: 'Charitable',
  E: 'Extremely Accepting',
};
const TOL_GLOSS =
  't (tolerance) = how valid the body considers other answers: S=Salvation issue (no other option valid; required for the Christian faith); O=Opposed (no other option valid for fellowship; some alternatives still Christian); D=Discerning (one or a few other options valid, requiring discernment); H=Charitable (most other options valid, faithful in-house debate); E=Extremely Accepting (all options valid; purely personal preference).';

function dbPath() {
  if (process.env.THEOCOMPASS_DB) return process.env.THEOCOMPASS_DB;
  if (!existsSync(D1_DIR)) throw new Error('local D1 directory not found: ' + D1_DIR);
  const files = readdirSync(D1_DIR).filter((f) => f.endsWith('.sqlite'));
  if (files.length === 0) throw new Error('no local D1 sqlite file under ' + D1_DIR);
  return join(D1_DIR, files[0]);
}

function openDb() {
  return new DatabaseSync(dbPath(), { readOnly: true });
}

function words(s) {
  return String(s ?? '').trim().split(/\s+/).filter(Boolean).length;
}

function clip(s, n) {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + '…';
}

function parseIds(raw) {
  return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

function parseScope(scope) {
  if (!['quick', 'standard', 'deep'].includes(scope)) throw new Error('scope must be quick|standard|deep');
  return scope;
}

function inScopeWhere(scope) {
  if (scope === 'quick') return 'include_quick = 1';
  if (scope === 'deep') return '1 = 1';
  return '(include_quick = 1 OR include_standard = 1)';
}

function scopeQuestions(db, scope) {
  const rows = db.prepare(`select id, full_text, display_order_quick from questions where ${inScopeWhere(scope)} order by display_order_quick`).all();
  return rows.map((q) => ({
    id: q.id,
    text: q.full_text,
    options: db.prepare('select id, answer_text from answer_options where question_id = ? order by id').all(q.id),
  }));
}

/** Lazy silences: no selected option and a source ref that is only "No attestation". */
export function lazySilenceQuestionIds(db, id) {
  return db
    .prepare(
      `select a.question_id from denomination_answers a
       where a.denomination_id = ?
         and not exists (select 1 from denomination_selected_options s where s.denomination_id = a.denomination_id and s.question_id = a.question_id)
         and exists (select 1 from source_refs r where r.table_name = 'denomination_answers' and r.row_id = a.denomination_id || '|' || a.question_id
                     and (r.citation_text like 'No attestation%' or r.citation_text like '%silence inferred%'))`,
    )
    .all(id)
    .map((r) => r.question_id);
}

/** Legacy answered rows inside the scope that violate the answer rules: no
 * citation on the answer, text over the 15-word cap, or a concatenation of
 * several options (answer_option_id is null while an option text is stored). */
export function legacyDirtyQuestionIds(db, id, scope) {
  const where = inScopeWhere(scope).replaceAll('include_quick', 'q.include_quick').replaceAll('include_standard', 'q.include_standard');
  return db
    .prepare(
      `select s.question_id from denomination_selected_options s
       join questions q on q.id = s.question_id
       where s.denomination_id = ? and ${where}
         and trim(coalesce(s.answer_text, '')) <> ''
         and (
           (length(trim(s.answer_text)) - length(replace(trim(s.answer_text), ' ', '')) + 1) > 15
           or s.answer_option_id is null
           or not exists (select 1 from source_refs r where r.table_name = 'denomination_answers' and r.row_id = s.denomination_id || '|' || s.question_id and r.field_name = 'answer')
         )`,
    )
    .all(id)
    .map((r) => r.question_id);
}

/** All rows rework has to (re)author for one denomination within a scope. */
export function reworkTargets(db, id, scope, validQids) {
  const out = new Set(lazySilenceQuestionIds(db, id));
  for (const qid of legacyDirtyQuestionIds(db, id, scope)) out.add(qid);
  return [...out].filter((qid) => validQids(qid));
}

/** Rows whose answer cites an inferred basis: re-author their explanation and certainty. */
export function inferredTargets(db, id, scope, validQids) {
  const where = inScopeWhere(scope).replaceAll('include_quick', 'q.include_quick').replaceAll('include_standard', 'q.include_standard');
  return db
    .prepare(
      `select distinct a.question_id from denomination_answers a
       join questions q on q.id = a.question_id
       join source_refs r on r.table_name = 'denomination_answers'
         and r.row_id = a.denomination_id || '|' || a.question_id
         and r.field_name = 'answer' and r.is_inferred = 1
       where a.denomination_id = ? and ${where}
       order by q.display_order_quick`,
    )
    .all(id)
    .map((r) => r.question_id)
    .filter((qid) => validQids(qid));
}

/* ------------------------------------------------------------------ packs */

function parsePack(id) {
  const file = join(PACK_DIR, `${id}.md`);
  if (!existsSync(file)) return null;
  const md = readFileSync(file, 'utf8');
  const lines = md.split(/\r?\n/);
  const statusLine = lines.find((l) => l.startsWith('Status:')) ?? '';
  const sections = {};
  let cur = null;
  for (const line of lines) {
    const m = line.match(/^##\s+(\d)\.\s/);
    if (m) { cur = m[1]; sections[cur] = []; continue; }
    if (cur) sections[cur].push(line);
  }
  // identity: - **Name:** value  and  **Self-description (data):** ...
  const ident = {};
  for (const l of sections['1'] ?? []) {
    const m = l.match(/^- \*\*([^*]+):\*\*\s*(.+)$/);
    if (m) ident[m[1].trim()] = clip(m[2], 400);
  }
  const selfDesc = (sections['1'] ?? []).find((l) => l.startsWith('**Self-description'));
  if (selfDesc) ident['Self-description'] = clip(selfDesc.replace(/^\*\*Self-description[^*]*\*\*\s*/, ''), 400);
  // sources: bullets "- **Title** — rest ... Authoritative for: ..."
  const sources = (sections['2'] ?? [])
    .filter((l) => /^- /.test(l))
    .map((l) => {
      const title = l.match(/^- \*\*(.+?)\*\*/)?.[1] ?? l.replace(/^- /, '').split(' — ')[0];
      const auth = l.split(/Authoritative for:\s*/i)[1] ?? '';
      return clip(`${title}${auth ? ' — ' + auth : ''}`, 200);
    });
  // ledger rows: | QID | Question | cert/tol | answer | evidence |
  const ledger = {};
  for (const l of sections['3'] ?? []) {
    if (!l.startsWith('|')) continue;
    const cells = l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
    if (cells.length < 5 || !/^[A-Z]{2,4}_\d{2}$/.test(cells[0])) continue;
    let ev = cells[4].replace(/\*\*|__|`/g, '');
    ev = ev.replace(/candidate:\s*silence\s*\([^)]*\)\s*(?:—|–|-)?\s*inferred?/gi, '')
      .replace(/\bunattested\b;?/gi, '')
      .replace(/\s*—\s*\./g, ' —')
      .replace(/^[\s—.;,]+/, '')
      .replace(/\s+/g, ' ').trim();
    ledger[cells[0]] = clip(ev, 150);
  }
  return { status: clip(statusLine, 260), ident, sources, ledger };
}

/* ------------------------------------------------------------------ prompt */

const INSTRUCTIONS = [
  '# Task: author one MINISTRY PROFILE batch (one-pass, no tools)',
  'You are the drafter. Do NOT call any tool; do NOT browse. Use only this prompt (question bank + denomination context) and your own historical/theological knowledge. This batch replaces the multi-step tc_authoring workflow: you write one JSON object, the tc_authoring_checklist_save script validates and saves it.',
  '',
  '## Rule digest (binding)',
  '- Every listed question ID must get exactly one row. Choose option ids ONLY from that question\'s option list. Usually one option; several only when the body genuinely holds both (selecting two opposing options is almost always wrong).',
  '- EVIDENCE ORDER: primary source → solid secondary source → inference. These rows have no direct written attestation, so infer the MOST PROBABLE stance from the denomination\'s context: family, founding setting, region, accepted authorities, practices, what it explicitly rejected. Think like a careful historian of this tradition; avoid generic stereotypes about its family.',
  '- NEVER TREAT AN ANSWER AS NEUTRAL. Silence is not a neutral midpoint: it scores 50, far from pole positions and near centrist bodies, distorting every comparison. A probable inferred stance is ALWAYS better than silence. If the body probably holds a stance, choose the best option and set its certainty from how strongly the context supports it (see below).',
  '- Silence and inference are TWO DIFFERENT THINGS. An inferred stance selects an option; it is never written as a silence and never labelled "silence inferred". Silence is allowed ONLY when the most probable stance is genuinely silence: (a) apathetic — the question does not apply to this body: c=N, t=D, opts []; or (b) hostile — the body rejects the question\'s premise: c=C, t=O, opts []. Silence must be argued (WHY it is, or why the question does not apply); "sources do not mention it" is NEVER a reason for silence.',
  '- Certainty: c=N (Not Sure), L (Leaning), P (Pretty Sure), C (Certain). For an INFERRED stance use N, L or P according to how strongly the body\'s known authorities, practices and rejections imply this stance: N = plausible but thin; L = a reasonable contextual inference; P = the known position strongly implies it. Never C (Certain) for an inference — Certain is only for a written primary/strong_secondary source, or the hostile-silence pair C+O. Rate the inference itself, not the absence of a quote.',
  '- ' + TOL_GLOSS,
  '- IMPORTANCE IS INDEPENDENT OF CERTAINTY, INCLUDING FOR INFERENCES. An inferred answer\'s tolerance t still ranges across the whole importance spectrum according to how essential the inferred stance is to this body: E (non-essential, all options valid) ↔ H ↔ D ↔ O ↔ S (core dogma, no other option valid). Inference caps certainty only, never importance; do not default inferred rows to D or another single tier.',
  '- Output per row: [QID, c, t, [option ids], why, basis]',
  '   why   = rationale, <= 18 words: what the body holds/rejects and why that option is the probable stance (or why silence). No invented quotes, no URLs, no citations you cannot support.',
  '   basis = THE VISIBLE INFERENCE EXPLANATION for an inferred stance: one concise specific sentence, 10-25 words, saying WHY this stance follows from THIS denomination\'s known history, authorities, practices or explicit rejections — name the concrete belief/practice and link it to the stance on this question. Example: "Historians reconstruct their general afterlife framework from their strict adherence to Second Temple Judaism and their rejection of Pauline theology…". Write it as a complete sentence a curious reader can understand; shorter is better when the WHY stays concrete. NOT a bare citation list, NOT "inferred from context", NEVER "no attestation", NEVER "silence inferred", no URLs. For a genuine silence, state why it is a silence.',
  '- Reply with ONLY one JSON object (no markdown fences, no commentary): {"DENOM_XXX":[["QID","P","D",["OPT_ID"],"why","basis"], ...], ...}',
].join('\n');

export function buildPrompt(ids, scope, mode = 'rework') {
  const db = openDb();
  const questions = scopeQuestions(db, scope);
  const qById = new Map(questions.map((q) => [q.id, q]));
  const targets = {};
  for (const id of ids) {
    if (mode === 'rework') targets[id] = reworkTargets(db, id, scope, (qid) => qById.has(qid));
    else if (mode === 'inferred') targets[id] = inferredTargets(db, id, scope, (qid) => qById.has(qid));
    else targets[id] = questions.map((q) => q.id);
  }
  const needed = new Set();
  for (const id of ids) for (const q of targets[id]) needed.add(q);
  if (needed.size === 0) throw new Error('no target rows: nothing to author for ' + ids.join(', ') + ' / ' + mode);

  const parts = [INSTRUCTIONS, '', '## Question bank (shared by every denomination)', ''];
  for (const q of questions) {
    if (!needed.has(q.id)) continue;
    const bank = q.options.map((o) => `${o.id}=${clip(o.answer_text, 110)}`).join(' | ');
    parts.push(`${q.id}: ${q.text}`, `  options: ${bank}`);
  }
  parts.push('', '## Denominations', '');
  for (const id of ids) {
    const d = db.prepare('select id, name, family, founded_year, region_origin, description, is_active from denominations where id = ?').get(id);
    if (!d) throw new Error('unknown denomination ' + id);
    const pack = parsePack(id);
    parts.push(`### ${id} — ${d.name}`);
    parts.push(`Family: ${d.family} | Founded: ${d.founded_year} | Region: ${d.region_origin} | Active: ${d.is_active ? 'yes' : 'no'}`);
    parts.push(`Description: ${clip(d.description, 480)}`);
    if (pack) {
      if (pack.status) parts.push(`Researcher status: ${pack.status}`);
      if (pack.sources.length) parts.push(`Sources studied: ${pack.sources.join(' ;; ')}`);
    }
    parts.push(`Rows to author (${mode === 'rework' ? 'currently lazy-silence; re-derive each' : mode === 'inferred' ? 'currently inferred stance; re-author each with a specific WHY explanation and calibrated certainty' : 'full ' + scope + ' scope'}):`, '');
    const rows = targets[id];
    const ledger = pack?.ledger ?? {};
    for (const qid of rows) {
      const q = qById.get(qid);
      const cue = ledger[qid] || '';
      parts.push(`- ${qid} (${clip(q.text, 70)})${cue ? ` — evidence cue: ${cue}` : ' — no direct evidence in pack; infer from context'}`);
    }
    parts.push('');
  }
  parts.push('Return the JSON object for all ' + ids.length + ' denomination(s) now. Every QID listed above exactly once.');
  return parts.join('\n');
}

/* ------------------------------------------------------------------ save */

export function validateReply(reply, ids, targets, questionsById, scope) {
  const errors = [];
  const parsed = {};
  for (const id of ids) {
    const rows = reply[id];
    if (!Array.isArray(rows)) { errors.push(`${id}: missing rows array`); continue; }
    const want = new Set(targets[id]);
    const got = new Set();
    const normalized = [];
    for (const [i, raw] of rows.entries()) {
      const where = `${id}[${i}]`;
      if (!Array.isArray(raw) || raw.length !== 6) { errors.push(`${where}: expected [QID,c,t,[opts],why,basis]`); continue; }
      const [qid, c, t, opts, why, basis] = raw;
      if (!want.has(qid)) { errors.push(`${where}: ${qid} is not a target question`); continue; }
      if (got.has(qid)) { errors.push(`${where}: duplicate ${qid}`); continue; }
      got.add(qid);
      const q = questionsById.get(qid);
      if (!(c in CERT)) errors.push(`${where} ${qid}: bad certainty code ${JSON.stringify(c)}`);
      if (!(t in TOL)) errors.push(`${where} ${qid}: bad tolerance code ${JSON.stringify(t)}`);
      if (!Array.isArray(opts)) { errors.push(`${where} ${qid}: opts must be an array`); continue; }
      const valid = new Set(q.options.map((o) => o.id));
      for (const o of opts) if (!valid.has(o)) errors.push(`${where} ${qid}: unknown option ${JSON.stringify(o)}`);
      let w = String(why ?? '').trim();
      const b = String(basis ?? '').trim();
      if (w === '') errors.push(`${where} ${qid}: why is required`);
      if (b === '') errors.push(`${where} ${qid}: basis is required`);
      if (words(w) > 50) errors.push(`${where} ${qid}: why is ${words(w)} words (max 50)`);
      if (words(b) > 25) errors.push(`${where} ${qid}: basis/explanation is ${words(b)} words (max 25)`);
      if (words(b) < 10) errors.push(`${where} ${qid}: basis/explanation is ${words(b)} words — write a specific 10-25 word explanation of WHY this stance is held/inferred`);
      if (/^https?:\/\//i.test(b)) errors.push(`${where} ${qid}: basis must be an explanation, not a URL`);
      if (/\bno attestation\b|\bsilence inferred\b|\binferred from (?:the )?context\b|\bgeneral context\b/i.test(b)) {
        errors.push(`${where} ${qid}: explanation is generic/forbidden ("no attestation", "silence inferred" or "inferred from context"); state the specific belief/practice and why it implies this stance`);
      }
      const silent = opts.length === 0;
      if (silent) {
        const pair = CERT[c] + '+' + TOL[t];
        if (pair !== 'Not Sure+Discerning' && pair !== 'Certain+Opposed') {
          errors.push(`${where} ${qid}: empty opts requires a silence pair (N+D apathetic or C+O hostile), got ${pair}`);
        }
      } else {
        if (CERT[c] === 'Certain') {
          errors.push(`${where} ${qid}: an inferred stance cannot be Certain (got Certain) — use c=P (Pretty Sure), c=L (Leaning) or c=N (Not Sure) by how strongly the context supports it`);
        }
        if (!['Not Sure', 'Leaning', 'Pretty Sure'].includes(CERT[c])) {
          errors.push(`${where} ${qid}: bad certainty ${JSON.stringify(c)} for an answered row`);
        }
      }
      normalized.push({ qid, c: CERT[c], t: TOL[t], opts: opts.map(String), why: w, basis: b });
    }
    for (const qid of want) if (!got.has(qid)) errors.push(`${id}: missing target ${qid}`);
    parsed[id] = normalized;
  }
  return { ok: errors.length === 0, errors, parsed };
}

/** Build the 4 sparse proposals (answer_text, option_ids, certainty, tolerance) for one row. */
export function rowToProposals(row, question) {
  const silent = row.opts.length === 0;
  const text = silent
    ? ''
    : question.options.filter((o) => row.opts.includes(o.id)).map((o) => o.answer_text).join(', ');
  const src = [{ title: row.basis, inferred: true }];
  const why = row.why;
  if (words(why) > 50) throw new Error(`rationale too long for ${question.id}: ${words(why)} words`);
  return [
    { target: `answer:${question.id}:answer_text`, value: text, rationale: why, sources: src, score: 7 },
    { target: `answer:${question.id}:option_ids`, value: row.opts, rationale: why, sources: src, score: 6 },
    { target: `answer:${question.id}:certainty`, value: row.c, rationale: why, score: 7 },
    { target: `answer:${question.id}:tolerance`, value: row.t, rationale: why, score: 5 },
  ];
}

/** Evidence-only proposals for in-scope questions that already have an answer and
 * are not being reworked: the sparse save expands them as "keep", and without
 * their existing citations the uncited-answer rule fires on untouched rows. */
export function existingCitationProposals(db, id, questions, targetSet) {
  const rows = db
    .prepare(
      "select row_id, citation_text, url, is_inferred, source_strength from source_refs where table_name = 'denomination_answers' and row_id like ? order by id",
    )
    .all(`${id}|%`);
  const byQid = new Map();
  for (const r of rows) {
    const qid = r.row_id.slice(id.length + 1);
    if (!byQid.has(qid)) byQid.set(qid, []);
    if (!r.citation_text) continue;
    byQid.get(qid).push(
      r.is_inferred
        ? { title: r.citation_text, inferred: true }
        : { title: r.citation_text, ...(r.url ? { url: r.url } : {}), strength: r.source_strength || 'secondary' },
    );
  }
  const answered = new Set(
    db.prepare('select question_id from denomination_selected_options where denomination_id = ?').all(id).map((r) => r.question_id),
  );
  const out = [];
  for (const q of questions) {
    if (targetSet.has(q.id)) continue;
    const src = byQid.get(q.id) ?? [];
    if (!answered.has(q.id) || src.length === 0) continue;
    out.push({ target: `answer:${q.id}:answer_text`, sources: src });
  }
  return out;
}

async function loadTools() {
  const mod = await import(pathToFileURL(join(ROOT, 'plugins/theocompass-authoring/index.js')).href);
  const tools = new Map();
  mod.apply({ tools: { register(t) { tools.set(t.name, t); } } }, {});
  return tools;
}

async function save(ids, scope, replyFiles, dryRun) {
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
  for (const id of ids) {
    targets[id] = mode === 'rework' ? reworkTargets(db, id, scope, (qid) => qById.has(qid))
      : mode === 'inferred' ? inferredTargets(db, id, scope, (qid) => qById.has(qid))
      : questions.map((q) => q.id);
  }
  const v = validateReply(reply, ids, targets, qById, scope);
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
    console.log(`\n${id}: ${rows.length} rows, ${rows.length - silent} inferred stance(s), ${silent} justified silence(s)`);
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

/* ------------------------------------------------------------------ CLI */

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const arg = (name, def) => {
    const i = argv.indexOf('--' + name);
    return i >= 0 ? argv[i + 1] : def;
  };
  const flag = (name) => argv.includes('--' + name);
  if (!cmd || !['prompt', 'save'].includes(cmd)) {
    console.error('usage: onepass.mjs prompt|save --ids DENOM_004,DENOM_009 --scope quick [--mode rework|inferred|full] [--out file] [--proposals file ...] [--dry-run]');
    process.exit(2);
  }
  const ids = parseIds(arg('ids'));
  const scope = parseScope(arg('scope', 'quick'));
  const mode = arg('mode', 'rework');
  if (cmd === 'prompt') {
    const text = buildPrompt(ids, scope, mode);
    const out = arg('out');
    if (out) { writeFileSync(resolve(out), text); console.error(`wrote ${out} (${text.length} chars, ~${Math.round(text.length / 4)} tokens)`); }
    else process.stdout.write(text + '\n');
    return;
  }
  const files = [];
  for (let i = 0; i < argv.length; i++) if (argv[i] === '--proposals') files.push(resolve(argv[i + 1]));
  if (files.length === 0) { console.error('--proposals <reply.json> is required'); process.exit(2); }
  process.env.ONEPASS_MODE = mode;
  await save(ids, scope, files, flag('dry-run'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
