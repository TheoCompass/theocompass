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
import { parseEvidencePack } from './evidence-pack.mjs';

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
  const parsed = parseEvidencePack(md);
  const sources = [...parsed.catalogue.values()].map(
    (s) => `${s.id} [${s.strength}] ${s.citation} — ${s.url}${s.authoritativeFor ? ` — authoritative for: ${s.authoritativeFor}` : ''}`,
  );
  return { status: clip(parsed.status, 260), ident: parsed.ident, sources, parsed };
}

/* ------------------------------------------------------------------ prompt */

const INSTRUCTIONS = [
  '# Task: author one MINISTRY PROFILE batch (one-pass, no tools)',
  'You are the drafter. Do NOT call any tool; do NOT browse. Use ONLY this prompt (question bank + evidence pack) and your own historical/theological reasoning. You write one JSON object; the tc_authoring_checklist_save script validates and saves it.',
  '',
  '## Rule digest (binding)',
  '- Every listed question ID must get exactly one row. Choose option ids ONLY from that question\'s option list. Usually one option; several only when the body genuinely holds both (selecting two opposing options is almost always wrong).',
  '- THE EVIDENCE PACK IS THE SINGLE SOURCE OF TRUTH for provenance. Its Source catalogue lists every permitted source (ID, citation, URL, strength). The Question ledger fixes each question\'s provenance: Sources lists real catalogue IDs, or — means the row is inferred.',
  '- PROVENANCE IS FIXED BY THE PACK, NOT BY YOU. If a row lists Sources (e.g. S1, S3), the answer is SOURCED: do not label it inferred (no inference label even if only a secondary source is listed; only `inferred: true` creates that label). Base the answer on the listed sources. If a row\'s Sources is —, the answer is INFERRED: choose the most probable stance supported by the row\'s Inference basis and the denomination context, and copy the pack\'s Inference / basis text UNCHANGED into the basis field.',
  '- NEVER invent sources, URLs, titles or quotes. Never cite a source ID that is not in the row\'s Sources cell. Never attach an inference basis to a sourced row; never attach a real source to an inferred row.',
  '- EVIDENCE FIRST: a primary source is preferred. When the pack assigns a primary (or other real) source to the question, the answer is sourced and must follow that source\'s sense — it is not an inference. Never turn a sourced row into silence or inference.',
  '- NEVER TREAT AN ANSWER AS NEUTRAL. Silence is not a neutral midpoint: it scores 50, far from pole positions and near centrist bodies, distorting every comparison. A probable stance is ALWAYS better than silence. If the body probably holds a stance, choose the best option and set certainty from how strongly the context supports it (see below).',
  '- Silence and inference are TWO DIFFERENT THINGS. An inferred stance selects an option; it is never written as a silence and never labelled "silence inferred". Silence is allowed ONLY when the most probable stance is genuinely silence: (a) apathetic — the question does not apply to this body: c=N, t=D, opts []; or (b) hostile — the body rejects the question\'s premise: c=C, t=O, opts []. Silence must be argued (WHY it is, or why the question does not apply); "sources do not mention it" is NEVER a reason for silence. A hostile silence (C+O) requires a real primary/strong_secondary source assigned in the pack; an inferred row cannot be hostile C+O.',
  '- Certainty: c=N (Not Sure), L (Leaning), P (Pretty Sure), C (Certain). For an INFERRED row (Sources —) use N, L or P according to how strongly the known authorities, practices and rejections imply the stance: N = plausible but thin; L = a reasonable contextual inference; P = the known position strongly implies it. Never C (Certain) for an inferred row. For a SOURCED row, C is allowed only when its listed sources include a primary or strong_secondary source; otherwise use P (or lower). Rate the support, not the absence of a quote.',
  '- ' + TOL_GLOSS,
  '- IMPORTANCE IS INDEPENDENT OF CERTAINTY, INCLUDING FOR INFERENCES. An inferred answer\'s tolerance t still ranges across the whole importance spectrum according to how essential the inferred stance is to this body: E (non-essential, all options valid) ↔ H ↔ D ↔ O ↔ S (core dogma, no other option valid). Inference caps certainty only, never importance; do not default inferred rows to D or another single tier.',
  '- Output per row: [QID, c, t, [option ids], why, basis]',
  '   why   = rationale, <= 18 words: what the body holds/rejects and why that option is the probable stance (or why silence). No invented quotes, no URLs.',
  '   basis = for an INFERRED row (pack Sources —): copy the row\'s Inference / basis cell from the pack verbatim (it is already a specific 10-25 word explanation of WHY from this body\'s known history, authorities, practices or explicit rejections; do not shorten, paraphrase, or replace it; no URLs). For a SOURCED row (pack Sources lists IDs): write exactly "—".',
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

  const packs = {};
  for (const id of ids) {
    const pack = parsePack(id);
    if (!pack) throw new Error(`evidence pack missing: docs/evidence-packs/${id}.md is the single source of truth`);
    if (pack.parsed.errors.length > 0) {
      throw new Error(`evidence pack ${id} is not valid (§2–§3 structured tables): ${pack.parsed.errors.join('; ')}`);
    }
    for (const qid of targets[id]) {
      if (!pack.parsed.ledger.has(qid)) throw new Error(`evidence pack ${id} has no §3 ledger row for target ${qid}`);
    }
    packs[id] = pack;
  }

  const parts = [INSTRUCTIONS, '', '## Question bank (shared by every denomination)', ''];
  for (const q of questions) {
    if (!needed.has(q.id)) continue;
    const bank = q.options.map((o) => `${o.id}=${clip(o.answer_text, 110)}`).join(' | ');
    parts.push(`${q.id}: ${q.text}`, `  options: ${bank}`);
  }
  parts.push('', '## Denominations and their evidence packs', '');
  for (const id of ids) {
    const d = db.prepare('select id, name, family, founded_year, region_origin, description, is_active from denominations where id = ?').get(id);
    if (!d) throw new Error('unknown denomination ' + id);
    const pack = packs[id];
    parts.push(`### ${id} — ${d.name}`);
    parts.push(`Family: ${d.family} | Founded: ${d.founded_year} | Region: ${d.region_origin} | Active: ${d.is_active ? 'yes' : 'no'}`);
    parts.push(`Description: ${clip(d.description, 480)}`);
    if (pack.status) parts.push(`Researcher status: ${pack.status}`);
    parts.push('', '**Source catalogue (single source of truth; cite only these IDs):**', '');
    for (const line of pack.sources) parts.push(`- ${line}`);
    parts.push('', `**Rows to author (${mode === 'rework' ? 'currently lazy-silence; re-derive each' : mode === 'inferred' ? 'currently inferred stance; re-author each using the pack provenance' : 'full ' + scope + ' scope'}):**`, '');
    const rows = targets[id];
    for (const qid of rows) {
      const q = qById.get(qid);
      const lr = pack.parsed.ledger.get(qid);
      if (lr.sources.length > 0) {
        parts.push(`- ${qid} (${clip(q.text, 70)}) — SOURCED; use Sources: ${lr.sources.join(', ')}; answer must follow these cited sources; basis "—".`);
      } else {
        parts.push(`- ${qid} (${clip(q.text, 70)}) — INFERRED; Sources: —; Inference / basis (copy verbatim into basis): ${lr.inference}`);
      }
    }
    parts.push('');
  }
  parts.push('Return the JSON object for all ' + ids.length + ' denomination(s) now. Every QID listed above exactly once.');
  return parts.join('\n');
}

/* ------------------------------------------------------------------ save */

export function validateReply(reply, ids, targets, questionsById, scope, packs = {}) {
  const errors = [];
  const parsed = {};
  for (const id of ids) {
    const rows = reply[id];
    const pack = packs[id];
    if (!pack || pack.errors?.length) {
      errors.push(`${id}: valid structured evidence pack (§2–§3) is required (${(pack?.errors ?? ['missing pack']).join('; ')})`);
      continue;
    }
    if (!Array.isArray(rows)) { errors.push(`${id}: missing rows array`); continue; }
    const want = new Set(targets[id]);
    const got = new Set();
    const normalized = [];
    for (const [i, raw] of rows.entries()) {
      const where = `${id}[${i}]`;
      if (!Array.isArray(raw) || raw.length !== 6) { errors.push(`${where}: expected [QID,c,t,[opts],why,basis]`); continue; }
      const [qid, c, t, opts, why, basisRaw] = raw;
      if (!want.has(qid)) { errors.push(`${where}: ${qid} is not a target question`); continue; }
      if (got.has(qid)) { errors.push(`${where}: duplicate ${qid}`); continue; }
      got.add(qid);
      const q = questionsById.get(qid);
      if (!(c in CERT)) errors.push(`${where} ${qid}: bad certainty code ${JSON.stringify(c)}`);
      if (!(t in TOL)) errors.push(`${where} ${qid}: bad tolerance code ${JSON.stringify(t)}`);
      if (!Array.isArray(opts)) { errors.push(`${where} ${qid}: opts must be an array`); continue; }
      const valid = new Set(q.options.map((o) => o.id));
      for (const o of opts) if (!valid.has(o)) errors.push(`${where} ${qid}: unknown option ${JSON.stringify(o)}`);
      const lr = pack.ledger.get(qid);
      if (!lr) { errors.push(`${where} ${qid}: no §3 ledger row in the evidence pack`); continue; }
      let w = String(why ?? '').trim();
      if (w === '') errors.push(`${where} ${qid}: why is required`);
      if (words(w) > 50) errors.push(`${where} ${qid}: why is ${words(w)} words (max 50)`);
      let sourceRefs = [];
      const bRaw = String(basisRaw ?? '').trim();
      const b = bRaw === '—' || bRaw === '–' || bRaw === '-' ? '' : bRaw;
      if (lr.sources.length > 0) {
        // The pack assigns real sources: this row is sourced, never inferred.
        sourceRefs = lr.sources.map((sid) => {
          const s = pack.catalogue.get(sid);
          return { id: sid, citation: s.citation, url: s.url, strength: s.strength };
        });
        if (b !== '') {
          errors.push(`${where} ${qid}: row is SOURCED from the evidence pack (${lr.sources.join(', ')}), so basis must be "—"; it must not carry an inference explanation`);
        }
      } else {
        // The pack leaves Sources as —: this row is inferred, so it needs the specific basis.
        if (b === '') errors.push(`${where} ${qid}: inferred row (Sources —) requires basis copied from the pack's Inference / basis cell`);
        if (words(b) > 25) errors.push(`${where} ${qid}: basis/explanation is ${words(b)} words (max 25)`);
        if (words(b) < 10) errors.push(`${where} ${qid}: basis/explanation is ${words(b)} words — write a specific 10-25 word explanation of WHY this stance is inferred`);
        if (/^https?:\/\//i.test(b)) errors.push(`${where} ${qid}: basis must be an explanation, not a URL`);
        if (/\bno attestation\b|\bsilence inferred\b|\binferred from (?:the )?context\b|\bgeneral context\b/i.test(b)) {
          errors.push(`${where} ${qid}: explanation is generic/forbidden ("no attestation", "silence inferred" or "inferred from context"); state the specific belief/practice and why it implies this stance`);
        }
        if (b && lr.inference && b.replace(/\s+/g, ' ') !== lr.inference.replace(/\s+/g, ' ')) {
          errors.push(`${where} ${qid}: basis must match the pack's Inference / basis cell verbatim (the pack is the single source of truth)`);
        }
      }
      const silent = opts.length === 0;
      if (silent) {
        const pair = CERT[c] + '+' + TOL[t];
        if (pair !== 'Not Sure+Discerning' && pair !== 'Certain+Opposed') {
          errors.push(`${where} ${qid}: empty opts requires a silence pair (N+D apathetic or C+O hostile), got ${pair}`);
        }
        if (pair === 'Certain+Opposed' && !sourceRefs.some((s) => s.strength === 'primary' || s.strength === 'strong_secondary')) {
          errors.push(`${where} ${qid}: hostile silence (C+O) requires a primary or strong_secondary source assigned by the pack`);
        }
      } else {
        if (CERT[c] === 'Certain') {
          if (sourceRefs.length === 0) {
            errors.push(`${where} ${qid}: an inferred row (Sources —) cannot be Certain (got Certain) — use c=P (Pretty Sure), c=L (Leaning) or c=N (Not Sure)`);
          } else if (!sourceRefs.some((s) => s.strength === 'primary' || s.strength === 'strong_secondary')) {
            errors.push(`${where} ${qid}: Certain requires a primary or strong_secondary source; the pack assigned only ${sourceRefs.map((s) => s.strength).join(', ')} — use c=P or lower`);
          }
        }
      }
      normalized.push({ qid, c: CERT[c], t: TOL[t], opts: opts.map(String), why: w, basis: b, sourceRefs, inference: sourceRefs.length === 0 });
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
  // A real source wins: the answer is sourced and carries no inferred flag.
  // Only an inferred row (no sourceRefs) stores the inference basis instead.
  const src = Array.isArray(row.sourceRefs) && row.sourceRefs.length > 0
    ? row.sourceRefs.map((s) => ({ title: s.citation, url: s.url, strength: s.strength }))
    : [{ title: row.basis, inferred: true }];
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
