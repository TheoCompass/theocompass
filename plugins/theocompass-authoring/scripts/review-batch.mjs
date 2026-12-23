#!/usr/bin/env node
/**
 * review-batch.mjs — cheap, rigorous post-generation review of applied data.
 *
 * One compact prompt is handed to ONE tool-less subagent. For every row and
 * every denomination it must judge six independent checks:
 *   F factual    — is the chosen option the single most probable view?
 *   S split      — is the option set right (should it be split/unsplit)?
 *   Z silence    — is silence vs. stance right?
 *   C certainty  — does certainty match the strength of the evidence?
 *   I importance — does tolerance (importance) match the body's stance?
 *   R source     — is the cited source (or inference basis) the best evidence?
 *
 * Every current source also receives a 15–25 word description (a citation
 * note for written sources, the rationale for an inferred source).
 *
 * Usage:
 *   node scripts/review-batch.mjs prompt --ids DENOM_016,DENOM_017 --scope quick [--out /tmp/review-prompt.txt]
 *   node scripts/review-batch.mjs prompt --ids DENOM_016,DENOM_017,DENOM_018,DENOM_019 --scope quick --group-size 2 [--out-dir DIR]
 *   node scripts/review-batch.mjs check  --ids DENOM_016,DENOM_017 --scope quick --reply /tmp/reply.json [--out report.json]
 *   node scripts/review-batch.mjs apply  --report report.json[,more.json] [--dry-run]
 *   node scripts/review-batch.mjs summary --report report.json[,more.json]
 *
 * Scopes: quick, standard, standard-extra, deep, deep-extra, all. An in-scope
 * question with no stored answer row is rendered as MISSING ANSWER ROW and is
 * filled by the review's fix (an edit of that absent row; the save adds the
 * missing row). Absence is incomplete data, never a stance or silence.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { parseEvidencePack } from './evidence-pack.mjs';
import { createAdminClient, resolveAdminConfig } from '../lib/admin-client.js';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const D1_DIR = join(ROOT, 'theocompass-api/.wrangler/state/v3/d1/miniflare-D1DatabaseObject');
const PACK_DIR = join(ROOT, 'docs/evidence-packs');
const AUTHORING_DIR = join(ROOT, '.theocompass/authoring');
const REVIEW_DIR = join(ROOT, '.theocompass/reviews');

export const CERT = { N: 'Not Sure', L: 'Leaning', P: 'Pretty Sure', C: 'Certain' };
export const TOL = { S: 'Salvation issue', O: 'Opposed', D: 'Discerning', H: 'Charitable', E: 'Extremely Accepting' };
export const REVIEW_FLAGS = ['F', 'S', 'Z', 'C', 'I', 'R'];
export const FLAG_NAMES = {
  F: 'factual',
  S: 'split',
  Z: 'silence',
  C: 'certainty',
  I: 'importance',
  R: 'source',
};
export const DESCRIPTION_MIN_WORDS = 15;
export const DESCRIPTION_MAX_WORDS = 25;

const words = (s) => String(s ?? '').trim().split(/\s+/).filter(Boolean).length;
const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + '…';
};

function openDb() {
  if (process.env.THEOCOMPASS_DB) return new DatabaseSync(process.env.THEOCOMPASS_DB, { readOnly: true });
  if (!existsSync(D1_DIR)) throw new Error('local D1 directory not found: ' + D1_DIR);
  const files = readdirSync(D1_DIR).filter((f) => f.endsWith('.sqlite'));
  if (files.length === 0) throw new Error('no local D1 sqlite file under ' + D1_DIR);
  // Miniflare keeps several object files here (some empty); pick the one that
  // actually holds the schema instead of trusting readdir order.
  for (const f of files) {
    try {
      const db = new DatabaseSync(join(D1_DIR, f), { readOnly: true });
      const hasSchema = db.prepare("select 1 from sqlite_master where type = 'table' and name = 'questions'").get();
      if (hasSchema) return db;
      db.close();
    } catch {
      // not a usable database file — try the next one
    }
  }
  throw new Error('no local D1 sqlite file with the questions table under ' + D1_DIR);
}

function parseIds(raw) {
  return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

export function groupIds(ids, size) {
  const n = Number(size);
  if (!Number.isInteger(n) || n < 1) throw new Error(`group size must be a positive integer, got ${JSON.stringify(size)}`);
  const out = [];
  for (let i = 0; i < ids.length; i += n) out.push(ids.slice(i, i + n));
  return out;
}

function inScopeWhere(scope) {
  if (scope === 'quick') return 'q.include_quick = 1';
  if (scope === 'standard-extra') return 'q.include_standard = 1 AND coalesce(q.include_quick, 0) = 0';
  if (scope === 'deep-extra') return 'q.include_deep = 1 AND coalesce(q.include_standard, 0) = 0 AND coalesce(q.include_quick, 0) = 0';
  if (scope === 'standard') return 'q.include_standard = 1';
  if (scope === 'deep') return '1 = 1';
  if (scope === 'all') return '1 = 1';
  return '(q.include_quick = 1 OR q.include_standard = 1)';
}

export function scopeQuestions(db, scope) {
  const rows = db
    .prepare(
      `select q.id, q.full_text, q.display_order_quick from questions q where ${inScopeWhere(scope)}
       order by case when q.include_quick = 1 then 0 when coalesce(q.include_standard, 0) = 1 then 1 else 2 end,
                coalesce(q.display_order_quick, q.display_order_standard, q.display_order_deep, 0), q.id`,
    )
    .all();
  const out = [];
  const noOptions = [];
  for (const q of rows) {
    const options = db.prepare('select id, answer_text from answer_options where question_id = ? order by id').all(q.id);
    if (options.length === 0) noOptions.push(q.id);
    out.push({ id: q.id, text: q.full_text, options });
  }
  if (noOptions.length > 0) {
    const shown = noOptions.slice(0, 6).join(', ') + (noOptions.length > 6 ? ', …' : '');
    throw new Error(
      `${scope}: ${noOptions.length} in-scope question(s) have no answer options yet (${shown}); author their options before reviewing or editing answers for this scope`,
    );
  }
  return out;
}

export function isValidDescription(text) {
  const n = words(text);
  return typeof text === 'string' && n >= DESCRIPTION_MIN_WORDS && n <= DESCRIPTION_MAX_WORDS;
}

function loadReviewRows(db, id, questions, scope) {
  const reviewFile = join(AUTHORING_DIR, `denomination-data_${scope}_${id}.json`);
  const rationales = new Map();
  if (existsSync(reviewFile)) {
    try {
      const obj = JSON.parse(readFileSync(reviewFile, 'utf8'));
      for (const item of obj.items ?? []) {
        if (typeof item.target === 'string' && item.target.startsWith('answer:') && item.target.endsWith(':answer_text')) {
          const qid = item.target.slice('answer:'.length, -':answer_text'.length);
          if (item.rationale) rationales.set(qid, String(item.rationale));
        }
      }
    } catch {
      // A missing/unreadable authoring review only loses the old rationale hint;
      // the review itself still works from the applied data + evidence pack.
    }
  }
  const pack = parseEvidencePack(readFileSync(join(PACK_DIR, `${id}.md`), 'utf8'));
  const byCitation = new Map([...pack.catalogue.values()].map((s) => [s.citation.trim(), s]));
  const rows = [];
  for (const q of questions) {
    const a = db
      .prepare(
        `select a.certainty, a.tolerance, s.answer_option_id, s.answer_option_ids, s.answer_text
         from denomination_answers a
         left join denomination_selected_options s on s.denomination_id = a.denomination_id and s.question_id = a.question_id
         where a.denomination_id = ? and a.question_id = ?`,
      )
      .get(id, q.id);
    if (!a) {
      rows.push({ qid: q.id, missing: true, certainty: '', tolerance: '', opts: [], answer_text: '', sources: [], rationale: '', packSources: pack.ledger.get(q.id)?.sources ?? [], inference: pack.ledger.get(q.id)?.inference ?? '' });
      continue;
    }
    let opts = [];
    if (typeof a.answer_option_ids === 'string' && a.answer_option_ids.trim() !== '') {
      try {
        const parsed = JSON.parse(a.answer_option_ids);
        if (Array.isArray(parsed)) opts = parsed.map(String);
      } catch {
        // fall through to answer_option_id
      }
    }
    if (opts.length === 0 && a.answer_option_id) opts = [String(a.answer_option_id)];
    if (opts.length === 0 && String(a.answer_text ?? '').trim() !== '') {
      // Legacy row storing only concatenated text: try to match option texts.
      const text = String(a.answer_text);
      const hits = q.options.filter((o) => text === o.answer_text || text.split(', ').includes(o.answer_text)).map((o) => o.id);
      if (hits.length > 0) opts = hits;
    }
    const refs = db
      .prepare(
        `select id, citation_text, description, url, retrieved_at, is_inferred, source_strength
         from source_refs where table_name = 'denomination_answers' and row_id = ? and coalesce(field_name, '') = 'answer'
         order by id`,
      )
      .all(`${id}|${q.id}`);
    const ledger = pack.ledger.get(q.id);
    const sources = refs.map((r) => {
      const inferred = r.is_inferred === 1 || r.is_inferred === true;
      const cat = inferred ? null : byCitation.get(String(r.citation_text).trim());
      return {
        id: r.id,
        sid: inferred ? 'inferred' : cat ? cat.id : `?${clip(r.citation_text, 40)}`,
        citation_text: r.citation_text,
        description: r.description ?? '',
        url: r.url ?? '',
        retrieved_at: r.retrieved_at ?? '',
        is_inferred: inferred,
        source_strength: r.source_strength ?? (inferred ? 'inferred' : 'secondary'),
      };
    });
    rows.push({
      qid: q.id,
      missing: false,
      certainty: a.certainty,
      tolerance: a.tolerance,
      opts,
      answer_text: a.answer_text ?? '',
      sources,
      rationale: rationales.get(q.id) ?? ledger?.why ?? '',
      packSources: ledger?.sources ?? [],
      inference: ledger?.inference ?? '',
    });
  }
  return { id, pack, rows };
}

function loadDenomBasics(db, id) {
  const d = db.prepare('select id, name, family, founded_year, region_origin, description from denominations where id = ?').get(id);
  if (!d) throw new Error('unknown denomination ' + id);
  return d;
}

export function loadReviewData(ids, scope, db = openDb()) {
  const questions = scopeQuestions(db, scope);
  const out = {};
  for (const id of ids) {
    out[id] = { ...loadDenomBasics(db, id), ...loadReviewRows(db, id, questions, scope), questions };
  }
  return { questions, denominations: out };
}

/* ------------------------------------------------------------------ prompt */

const INSTRUCTIONS = [
  '# Task: RIGOROUS POST-GENERATION REVIEW of applied quick answers (one pass, no tools)',
  'You are the reviewer. Do NOT call tools or browse. Use ONLY this prompt (question bank, current answers, evidence pack catalogue) and your own historical/theological knowledge. Reply with ONE valid JSON object; a script validates it and saves it.',
  '',
  '## Six independent checks — apply ALL six to EVERY row',
  'F factual — Is the selected option the single most probable view of this body, given the evidence and its historical/theological context? Flag F if another option is clearly more probable, the answer contradicts the evidence, or a stance was chosen where it does not follow.',
  'S split — Is the option set right? Flag S if the body genuinely holds another option as well (add it), if two selected options are incompatible/opposed (remove one), or if a split selection is not actually warranted. Do not split on speculation; the default is one option.',
  'Z silence — Is silence vs. stance right? Flag Z if a stance row should be silence, or a silence should be a stance. Silence is NOT neutral or unknown: it is allowed only when the question applies to the body and the body holds the matter in tension without correction (Not Sure + Discerning) or rejects the premise outright (Certain + Opposed). An unknown answer is a probable low-certainty stance, not silence.',
  'C certainty — N Not Sure, L Leaning, P Pretty Sure, C Certain. C is allowed ONLY for an explicit primary or strong_secondary source that directly supports the answer; a solid contextual inference or single secondary witness is P or L; thin evidence is N. Inferred answers are never Certain.',
  'I importance (tolerance) — S Salvation issue, O Opposed, D Discerning, H Charitable, E Extremely Accepting. This is independent of certainty: judge how essential this stance is to the identity and boundaries of this body (S = no other option valid/salvific; O = other options invalid for fellowship; D = a few options valid; H = most options valid; E = all options valid/personal preference).',
  'R source/inference — Is the cited source (or inference) the best evidence case for THIS question and answer? Flag R if another source in this pack is clearly better, a relevant real source should replace an inference (a real primary source available for the question always beats inference), the inference basis is weak/generic/wrong, or a citation does not support the answer.',
  '',
  '## Absent rows — incomplete legacy data, never silence',
  '`- QID -> MISSING ANSWER ROW` means no answer record is stored for that in-scope question (the earlier workflow omitted apathetic silence rows instead of storing them). Absence is neither a stance nor a silence. Judge the question on the evidence and EDIT the absent row (fill it with the answer you judge most probable): flags must be "FSZCIR" (nothing applied, so no check passes), "descriptions" must be null, and fix must carry a complete answer: opts (option ids, or [] for a genuine silence), certainty, tolerance, sources and why. Never leave an absent row absent.',
  'A silence proposed for an absent row must still cite at least one source that explains why the body is silent (e.g. an inference or a written source for the tension/premise rejection).',
  '',
  '## Source descriptions — required for EVERY source on EVERY row',
  'Each source needs a specific 15–25 word description:',
  '- Written source: state what THIS source says about THIS question/answer (its citation content), not just a title or URL. Never invent a quotation or an unsupported detail.',
  '- Inferred source: give the rationale for this inference — the body\'s known belief/practice and why it implies this stance. It must be specific to this row; never use boilerplate such as "no attestation", "silence inferred", "general context" or one continuous sentence reused for every row.',
  '- If the current source list is kept (R not flagged): "descriptions" is an array aligned with the sources shown for the row, same order. Use "=" to keep an already-valid existing description; otherwise write 15–25 words.',
  '- If R is flagged and you provide fix.sources: set "descriptions" to null and put [sid, "15–25 word description"] for EVERY new source in fix.sources.',
  '',
  '## Output format',
  'Reply ONLY one JSON object, no markdown fences, no commentary:',
  '{"DENOM_016":[["GOD_01","......",["desc for source 1"]],["SCR_02","...C..",["desc for inferred source"]],["CHR_19","....R.",null,{"sources":[["S1","15-25 word description"]]}]]}',
  'Rows are 3 or 4 elements: [QID, flags, descriptions, fix?] in the SAME order as listed, every QID exactly once.',
  '- flags: exactly 6 characters in order F S Z C I R; "." passes, the uppercase letter flags that check (e.g. "...C.." only certainty fails; "..Z..." should be silence).',
  '- fix (required whenever any flag is not "."): object with ONLY the needed keys: opts (array of option ids, [] means silence), certainty (N|L|P|C), tolerance (S|O|D|H|E), why (<= 18 words rationale for the correction; required when opts or sources change), sources (non-empty array of [sid, "15–25 word description"]; sid = a source id in that denomination\'s catalogue, or "inferred" — an explicit silence still needs at least one source explaining it).',
  '- Every non-dot flag needs its correction: F/S/Z => opts; C => certainty; I => tolerance; R => sources. If changing opts makes the current certainty/tolerance illegal, include the corrected certainty/tolerance too.',
  '- A passing row has no fix (omit it or use null). Never add a fix for a row with all six dots.',
].join('\n');

export function buildReviewPrompt(ids, scope, data = loadReviewData(ids, scope)) {
  const { questions, denominations } = data;
  const parts = [INSTRUCTIONS, '', '## Question bank (shared by every denomination)', ''];
  for (const q of questions) {
    const bank = q.options.map((o) => `${o.id}=${clip(o.answer_text, 130)}`).join(' | ');
    parts.push(`${q.id}: ${q.text}`, `  options: ${bank}`);
  }
  parts.push('', '## Current data and evidence packs to review', '');
  for (const id of ids) {
    const d = denominations[id];
    const pack = d.pack;
    parts.push(`### ${id} — ${d.name}`);
    parts.push(`Family: ${d.family} | Founded: ${d.founded_year} | Region: ${d.region_origin}`);
    parts.push(`Description: ${clip(d.description, 420)}`);
    parts.push('', '**Source catalogue:**', '');
    for (const s of pack.catalogue.values()) {
      parts.push(`- ${s.id} [${s.strength}] ${s.citation} — ${clip(s.authoritativeFor, 220)}`);
    }
    parts.push('', '**Rows to review (current applied answer -> certainty/tolerance -> sources -> why):**', '');
    for (const r of d.rows) {
      if (r.missing) {
        parts.push(`- ${r.qid} -> MISSING ANSWER ROW (absent from data, NOT silence) | edit/fill it: flags "FSZCIR", descriptions null, complete fix (opts, certainty, tolerance, sources, why)`);
        continue;
      }
      const optText = r.opts.length === 0 ? 'SILENCE' : r.opts.join('+');
      const sec = `${r.opts.length === 0 ? 'Z' : 'A'}:${r.certainty[0] ?? '?'}/${r.tolerance[0] ?? '?'}`;
      const srcText = r.sources.length === 0
        ? 'no-source'
        : r.sources
            .map((s) => {
              const desc = s.description ? `desc="${clip(s.description, 150)}"` : 'desc=NONE';
              return s.is_inferred ? `INF(${desc})` : `${s.sid}(${desc})`;
            })
            .join('; ');
      const why = r.rationale ? clip(r.rationale, 150) : '';
      const basis = r.sources.some((s) => s.is_inferred) && r.sources[0]?.citation_text
        ? `; basis="${clip(r.sources[0].citation_text, 150)}"`
        : '';
      parts.push(`- ${r.qid} -> ${optText} | ${sec} | ${srcText}${basis}${why ? ` | why="${why}"` : ''}`);
    }
    parts.push('');
  }
  parts.push('Return the JSON object for all listed denominations now: every QID exactly once (MISSING ANSWER ROW entries included and filled by editing), every source described in 15–25 words.');
  return parts.join('\n');
}

/* ------------------------------------------------------------------ validate */

function parseSummaryRow(r) {
  return {
    qid: r.qid,
    missing: r.missing,
    certainty: r.certainty,
    tolerance: r.tolerance,
    opts: [...r.opts],
    answer_text: r.answer_text,
    sources: r.sources.map((s) => ({ ...s })),
    rationale: r.rationale,
  };
}

function optionText(question, opts) {
  return question.options
    .filter((o) => opts.includes(o.id))
    .map((o) => o.answer_text)
    .join(', ');
}

export function validateReviewReply(reply, ids, data) {
  const errors = [];
  const parsed = {};
  if (reply === null || typeof reply !== 'object' || Array.isArray(reply)) {
    return { ok: false, errors: ['reply must be one JSON object keyed by denomination id'], parsed: {} };
  }
  for (const id of ids) {
    const d = data.denominations[id];
    const rows = reply[id];
    if (!Array.isArray(rows)) {
      errors.push(`${id}: missing rows array`);
      continue;
    }
    const want = new Map(d.rows.map((r) => [r.qid, r]));
    const got = new Set();
    const out = [];
    for (const [i, raw] of rows.entries()) {
      const where = `${id}[${i}]`;
      if (!Array.isArray(raw) || raw.length < 3 || raw.length > 4) {
        errors.push(`${where}: expected [QID, flags, descriptions] or [QID, flags, descriptions, fix]`);
        continue;
      }
      const qid = raw[0];
      if (!want.has(qid)) {
        errors.push(`${where}: ${JSON.stringify(qid)} is not a row of ${id} ${d.scope ?? ''}`.trim());
        continue;
      }
      if (got.has(qid)) {
        errors.push(`${where}: duplicate ${qid}`);
        continue;
      }
      got.add(qid);
      const current = want.get(qid);
      const question = data.questions.find((q) => q.id === qid);
      const flags = raw[1];
      const descriptions = raw[2];
      const fixProvided = raw.length === 4 && raw[3] !== null && raw[3] !== undefined;
      if (typeof flags !== 'string' || flags.length !== 6) {
        errors.push(`${where} ${qid}: flags must be exactly 6 characters (F S Z C I R), got ${JSON.stringify(flags)}`);
        continue;
      }
      const flagChars = [...flags];
      let flagError = false;
      for (const [fi, ch] of flagChars.entries()) {
        if (ch !== '.' && ch !== REVIEW_FLAGS[fi]) {
          errors.push(`${where} ${qid}: flag ${fi + 1} must be "${REVIEW_FLAGS[fi]}" or ".", got ${JSON.stringify(ch)}`);
          flagError = true;
        }
      }
      if (flagError) continue;
      if (current.missing && flags !== 'FSZCIR') {
        errors.push(`${where} ${qid}: absent answer row (nothing applied) requires flags "FSZCIR" and a complete fix that fills (edits) the absent row`);
        continue;
      }
      const failed = REVIEW_FLAGS.filter((ch) => flagChars[REVIEW_FLAGS.indexOf(ch)] === ch);
      const fix = fixProvided ? raw[3] : null;
      if (fix !== null && (typeof fix !== 'object' || Array.isArray(fix))) {
        errors.push(`${where} ${qid}: fix must be an object or null`);
        continue;
      }
      if (failed.length === 0 && fix && Object.keys(fix).length > 0) {
        errors.push(`${where} ${qid}: a fix was provided but no check is flagged`);
        continue;
      }
      if (failed.length > 0 && (!fix || Object.keys(fix).length === 0)) {
        errors.push(`${where} ${qid}: flags ${failed.join('')} need a fix object`);
        continue;
      }
      const allowedFixKeys = new Set(['opts', 'certainty', 'tolerance', 'why', 'sources']);
      let fixError = false;
      if (fix) {
        for (const k of Object.keys(fix)) {
          if (!allowedFixKeys.has(k)) {
            errors.push(`${where} ${qid}: unknown fix key ${JSON.stringify(k)}`);
            fixError = true;
          }
        }
        if (fixError) continue;
        if ((failed.includes('F') || failed.includes('S') || failed.includes('Z')) && !('opts' in fix)) {
          errors.push(`${where} ${qid}: flagged ${failed.filter((f) => 'FSZ'.includes(f)).join('/')} requires fix.opts`);
          fixError = true;
        }
        if (failed.includes('C') && !('certainty' in fix)) {
          errors.push(`${where} ${qid}: flagged C requires fix.certainty`);
          fixError = true;
        }
        if (failed.includes('I') && !('tolerance' in fix)) {
          errors.push(`${where} ${qid}: flagged I requires fix.tolerance`);
          fixError = true;
        }
        if (failed.includes('R') && !('sources' in fix)) {
          errors.push(`${where} ${qid}: flagged R requires fix.sources`);
          fixError = true;
        }
        if (fixError) continue;
      }
      const final = parseSummaryRow(current);
      const finalSources = [];
      let why = current.rationale;
      let sourcesChanged = false;
      if (fix) {
        if ('opts' in fix) {
          if (!Array.isArray(fix.opts)) {
            errors.push(`${where} ${qid}: fix.opts must be an array of option ids ([] for silence)`);
            fixError = true;
          } else {
            const valid = new Set(question.options.map((o) => o.id));
            const seen = new Set();
            for (const o of fix.opts) {
              if (typeof o !== 'string' || !valid.has(o)) errors.push(`${where} ${qid}: fix.opts has unknown option ${JSON.stringify(o)}`);
              if (seen.has(o)) errors.push(`${where} ${qid}: fix.opts lists ${o} twice`);
              seen.add(o);
            }
            final.opts = fix.opts.map(String);
          }
        }
        if ('certainty' in fix) {
          if (!(fix.certainty in CERT)) errors.push(`${where} ${qid}: fix.certainty ${JSON.stringify(fix.certainty)} is not N|L|P|C`);
          else final.certainty = CERT[fix.certainty];
        }
        if ('tolerance' in fix) {
          if (!(fix.tolerance in TOL)) errors.push(`${where} ${qid}: fix.tolerance ${JSON.stringify(fix.tolerance)} is not S|O|D|H|E`);
          else final.tolerance = TOL[fix.tolerance];
        }
        if ('why' in fix) {
          const w = String(fix.why ?? '').trim();
          if (w === '') errors.push(`${where} ${qid}: fix.why is empty`);
          else if (words(w) > 25) errors.push(`${where} ${qid}: fix.why is ${words(w)} words (max 25)`);
          else why = w;
        }
        if (fixError) continue;
        if ('opts' in fix || 'sources' in fix) {
          if (!('why' in fix) || String(fix.why ?? '').trim() === '') {
            errors.push(`${where} ${qid}: changing opts or sources requires fix.why (<= 18 words)`);
            fixError = true;
          }
        }
      }
      if (fix && 'sources' in fix) {
        sourcesChanged = true;
        if (!Array.isArray(fix.sources)) {
          errors.push(`${where} ${qid}: fix.sources must be an array of [sid, description]`);
          fixError = true;
        } else {
          const seen = new Set();
          for (const entry of fix.sources) {
            if (!Array.isArray(entry) || entry.length !== 2) {
              errors.push(`${where} ${qid}: each fix.sources entry must be [sid, description]`);
              fixError = true;
              continue;
            }
            const [sid, desc] = entry;
            if (typeof sid !== 'string' || (sid !== 'inferred' && !d.pack.catalogue.has(sid))) {
              errors.push(`${where} ${qid}: fix.sources sid ${JSON.stringify(sid)} is not in the pack catalogue (or "inferred")`);
              fixError = true;
              continue;
            }
            if (seen.has(sid)) errors.push(`${where} ${qid}: fix.sources lists ${sid} twice`);
            seen.add(sid);
            if (!isValidDescription(desc)) {
              errors.push(`${where} ${qid}: description for ${sid} is ${words(desc)} words; must be 15–25 words`);
              fixError = true;
              continue;
            }
            if (sid === 'inferred') {
              finalSources.push({ sid: 'inferred', citation_text: desc, description: desc, url: '', retrieved_at: '', is_inferred: true, source_strength: 'inferred' });
            } else {
              const s = d.pack.catalogue.get(sid);
              finalSources.push({ sid, citation_text: s.citation, description: desc, url: s.url, retrieved_at: '', is_inferred: false, source_strength: s.strength });
            }
          }
        }
        if (descriptions !== null && descriptions !== undefined && !(Array.isArray(descriptions) && descriptions.length === 0)) {
          errors.push(`${where} ${qid}: descriptions must be null when fix.sources is provided (each new source carries its description)`);
          fixError = true;
        }
      } else {
        const curSources = current.sources;
        finalSources.push(...curSources.map((s) => ({ ...s })));
        if (!Array.isArray(descriptions)) {
          errors.push(`${where} ${qid}: descriptions must be an array aligned with the ${curSources.length} current source(s)`);
          fixError = true;
        } else if (descriptions.length !== curSources.length) {
          errors.push(`${where} ${qid}: descriptions has ${descriptions.length} entries but the row has ${curSources.length} source(s)`);
          fixError = true;
        } else {
          for (const [si, val] of descriptions.entries()) {
            const cur = curSources[si];
            if (val === '=') {
              if (!isValidDescription(cur.description)) {
                errors.push(`${where} ${qid}: descriptions[${si}] is "=" but the current description is missing or not 15–25 words`);
                fixError = true;
              }
            } else if (!isValidDescription(val)) {
              errors.push(`${where} ${qid}: descriptions[${si}] is ${words(val)} words; must be 15–25 words`);
              fixError = true;
            } else {
              finalSources[si].description = String(val).trim();
            }
          }
        }
      }
      if (fixError) continue;
      if (fix && 'why' in fix) final.rationale = why;
      final.sources = finalSources;
      final.certainty = final.certainty;
      final.tolerance = final.tolerance;
      const silent = final.opts.length === 0;
      const real = finalSources.filter((s) => !s.is_inferred);
      if (silent) {
        if (finalSources.length === 0) {
          errors.push(`${where} ${qid}: a silence needs at least one source explaining why the body is silent`);
          continue;
        }
        const pair = final.certainty + '+' + final.tolerance;
        if (pair !== 'Not Sure+Discerning' && pair !== 'Certain+Opposed') {
          errors.push(`${where} ${qid}: silence requires Not Sure+Discerning (apathetic) or Certain+Opposed (hostile), got ${pair}`);
          continue;
        }
        if (pair === 'Certain+Opposed' && !real.some((s) => s.source_strength === 'primary' || s.source_strength === 'strong_secondary')) {
          errors.push(`${where} ${qid}: hostile silence (Certain+Opposed) needs a primary or strong_secondary source`);
          continue;
        }
      } else {
        if (finalSources.length === 0) {
          errors.push(`${where} ${qid}: an answered row needs at least one source (use ["inferred", description] for an inference)`);
          continue;
        }
        if (final.certainty === 'Certain') {
          if (real.length === 0) {
            errors.push(`${where} ${qid}: an inferred answer cannot be Certain`);
            continue;
          }
          if (!real.some((s) => s.source_strength === 'primary' || s.source_strength === 'strong_secondary')) {
            errors.push(`${where} ${qid}: Certain requires a primary or strong_secondary source`);
            continue;
          }
        }
      }
      final.answer_text = silent ? '' : optionText(question, final.opts);
      const checks = Object.fromEntries(REVIEW_FLAGS.map((ch) => [FLAG_NAMES[ch], !failed.includes(ch)]));
      out.push({
        qid,
        flags,
        failed,
        checks,
        current: parseSummaryRow(current),
        proposed: fix ? {
          opts: final.opts,
          answer_text: final.answer_text,
          certainty: final.certainty,
          tolerance: final.tolerance,
          why: final.rationale,
          sources: final.sources.map((s) => ({ sid: s.sid, citation_text: s.citation_text, description: s.description, url: s.url, is_inferred: s.is_inferred, source_strength: s.source_strength })),
        } : null,
        descriptions: final.sources.map((s) => ({ sid: s.sid, citation_text: s.citation_text, is_inferred: s.is_inferred, description: s.description, kept: !sourcesChanged && current.sources.find((c) => c.sid === s.sid)?.description === s.description })),
      });
    }
    for (const qid of want.keys()) if (!got.has(qid)) errors.push(`${id}: missing row for ${qid}`);
    parsed[id] = out;
  }
  return { ok: errors.length === 0, errors, parsed };
}

export function buildReport(ids, scope, data, parsed, meta = {}) {
  const summary = {
    scope,
    denominations: ids.length,
    rows: 0,
    flaggedRows: 0,
    passAll: 0,
    flags: Object.fromEntries(REVIEW_FLAGS.map((f) => [f, 0])),
    descriptions: { total: 0, new: 0, kept: 0 },
    certainty: { before: {}, after: {} },
    tolerance: { before: {}, after: {} },
    contentChanges: 0,
    filled: 0,
  };
  const out = {};
  for (const id of ids) {
    const rows = parsed[id];
    out[id] = {
      name: data.denominations[id].name,
      rows: rows.map((r) => {
        summary.rows++;
        if (r.failed.length > 0) summary.flaggedRows++;
        else summary.passAll++;
        for (const f of r.failed) summary.flags[f]++;
        for (const d of r.descriptions) {
          summary.descriptions.total++;
          if (d.kept) summary.descriptions.kept++;
          else summary.descriptions.new++;
        }
        summary.certainty.before[r.current.certainty] = (summary.certainty.before[r.current.certainty] ?? 0) + 1;
        summary.certainty.after[(r.proposed?.certainty ?? r.current.certainty)] = (summary.certainty.after[r.proposed?.certainty ?? r.current.certainty] ?? 0) + 1;
        summary.tolerance.before[r.current.tolerance] = (summary.tolerance.before[r.current.tolerance] ?? 0) + 1;
        summary.tolerance.after[(r.proposed?.tolerance ?? r.current.tolerance)] = (summary.tolerance.after[r.proposed?.tolerance ?? r.current.tolerance] ?? 0) + 1;
        if (r.proposed) summary.contentChanges++;
        if (r.current?.missing) summary.filled++;
        return r;
      }),
    };
  }
  return { generatedAt: new Date().toISOString(), ...meta, scope, ids, summary, denominations: out };
}

/* ------------------------------------------------------------------ summary */

function flagText(flags) {
  return REVIEW_FLAGS.filter((f) => flags[f] > 0).map((f) => `${f}=${flags[f]}`).join(' ') || 'none';
}

/** Compact per-denomination counts for one validated review report. */
export function summarizeReport(report) {
  const ids = report.ids ?? Object.keys(report.denominations ?? {});
  const denominations = ids.map((id) => {
    const rows = report.denominations?.[id]?.rows ?? [];
    const flags = Object.fromEntries(REVIEW_FLAGS.map((f) => [f, 0]));
    let passAll = 0;
    let flagged = 0;
    let descriptions = 0;
    let descriptionsNew = 0;
    let contentChanges = 0;
    let filled = 0;
    for (const row of rows) {
      const failed = row.failed ?? [];
      if (failed.length > 0) {
        flagged++;
        for (const f of failed) flags[f] = (flags[f] ?? 0) + 1;
      } else {
        passAll++;
      }
      for (const d of row.descriptions ?? []) {
        descriptions++;
        if (!d.kept) descriptionsNew++;
      }
      if (row.proposed) contentChanges++;
      if (row.current?.missing) filled++;
    }
    return { id, name: report.denominations?.[id]?.name ?? '', rows: rows.length, passAll, flagged, filled, flags, descriptions, descriptionsNew, contentChanges };
  });
  const totals = { denominations: denominations.length, rows: 0, passAll: 0, flagged: 0, filled: 0, flags: Object.fromEntries(REVIEW_FLAGS.map((f) => [f, 0])), descriptions: 0, descriptionsNew: 0, contentChanges: 0 };
  for (const d of denominations) {
    totals.rows += d.rows;
    totals.passAll += d.passAll;
    totals.flagged += d.flagged;
    totals.filled += d.filled;
    totals.descriptions += d.descriptions;
    totals.descriptionsNew += d.descriptionsNew;
    totals.contentChanges += d.contentChanges;
    for (const f of REVIEW_FLAGS) totals.flags[f] += d.flags[f];
  }
  return { scope: report.scope, generatedAt: report.generatedAt, denominations, totals };
}

/** One-line total plus one line per denomination, for one or more reports. */
export function formatSummary(reports) {
  const list = Array.isArray(reports) ? reports : [reports];
  const lines = [];
  for (const report of list) {
    const s = summarizeReport(report);
    const t = s.totals;
    lines.push(`[${s.scope}] ${t.denominations} denomination(s), ${t.rows} rows: pass ${t.passAll}, flagged ${t.flagged} (${flagText(t.flags)}); descriptions new ${t.descriptionsNew}/${t.descriptions}; fixes ${t.contentChanges}${t.filled > 0 ? `; filled ${t.filled} absent row(s)` : ''}`);
    for (const d of s.denominations) {
      lines.push(`  ${d.id} ${d.name}: ${d.rows} rows | pass ${d.passAll} flagged ${d.flagged} (${flagText(d.flags)}) | desc new ${d.descriptionsNew}/${d.descriptions} | fixes ${d.contentChanges}${d.filled > 0 ? `; filled ${d.filled}` : ''}`);
    }
  }
  return lines.join('\n');
}

/* ------------------------------------------------------------------ apply */

function rowKey(id, qid) {
  return `${id}|${qid}`;
}

function sameOpts(a, b) {
  const x = [...(a ?? [])].map(String).sort();
  const y = [...(b ?? [])].map(String).sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

function sourceKey(ref) {
  return [ref.citation_text, ref.url ?? '', ref.is_inferred === true || ref.is_inferred === 1 ? 1 : 0, ref.source_strength ?? ''].join('\u0000');
}

function answerChanged(row) {
  const p = row.proposed;
  const c = row.current;
  if (!p) return false;
  if (c.missing) return true;
  return !sameOpts(p.opts, c.opts) || p.certainty !== c.certainty || p.tolerance !== c.tolerance;
}

/**
 * Pure planning step. Given a validated review report and the source refs
 * currently stored per row (`${denomId}|${qid}` map), work out the exact
 * writes: one sparse answer PATCH per changed denomination, source-ref
 * upserts for new sources and new descriptions, and deletes for refs that are
 * no longer wanted. No I/O happens here.
 */
export function buildApplyPlan(report, storedByRow) {
  const ids = report.ids ?? Object.keys(report.denominations ?? {});
  const plan = {
    answerPatches: [],
    refs: [],
    deleteIds: [],
    summary: { answerPatches: 0, answers: 0, refs: 0, inserts: 0, updates: 0, deletes: 0 },
  };
  const lookup = (key) => {
    if (storedByRow instanceof Map) return storedByRow.get(key) ?? [];
    return storedByRow?.[key] ?? [];
  };
  for (const id of ids) {
    const answers = [];
    for (const row of report.denominations[id]?.rows ?? []) {
      const qid = row.qid;
      const key = rowKey(id, qid);
      const desiredRaw = row.proposed ? row.proposed.sources : row.current.sources;
      const descs = row.descriptions ?? [];
      if (!Array.isArray(desiredRaw)) throw new Error(`report row ${id} ${qid} has no source list`);
      if (descs.length !== desiredRaw.length) {
        throw new Error(`report row ${id} ${qid}: ${descs.length} description(s) for ${desiredRaw.length} source(s)`);
      }
      const desired = desiredRaw.map((s, i) => {
        const description = String(descs[i]?.description ?? '').trim();
        if (!isValidDescription(description)) {
          throw new Error(`invalid description for ${id} ${qid} source ${s.sid ?? s.citation_text}: must be ${DESCRIPTION_MIN_WORDS}–${DESCRIPTION_MAX_WORDS} words`);
        }
        return {
          row_id: key,
          citation_text: s.citation_text,
          description,
          url: s.url ?? '',
          retrieved_at: s.retrieved_at ?? '',
          is_inferred: s.is_inferred === true || s.is_inferred === 1,
          source_strength: s.source_strength ?? (s.is_inferred ? 'inferred' : 'secondary'),
        };
      });
      const stored = [...lookup(key)];
      const usedStored = new Set();
      const doneDesired = new Set();
      // 1) identical identity + same description: keep as is.
      for (const [di, d] of desired.entries()) {
        const si = stored.findIndex((s, i) => !usedStored.has(i) && sourceKey(s) === sourceKey(d) && String(s.description ?? '').trim() === d.description);
        if (si >= 0) {
          usedStored.add(si);
          doneDesired.add(di);
        }
      }
      // 2) same identity, different description -> update; missing -> insert.
      const toRef = (d, storedRef) => ({
        table_name: 'denomination_answers',
        row_id: d.row_id,
        field_name: 'answer',
        citation_text: d.citation_text,
        description: d.description,
        url: d.url,
        retrieved_at: storedRef?.retrieved_at ?? d.retrieved_at,
        is_inferred: d.is_inferred,
        source_strength: d.source_strength,
      });
      for (const [di, d] of desired.entries()) {
        if (doneDesired.has(di)) continue;
        const si = stored.findIndex((s, i) => !usedStored.has(i) && sourceKey(s) === sourceKey(d));
        if (si >= 0) {
          usedStored.add(si);
          plan.refs.push(toRef(d, stored[si]));
          plan.summary.updates++;
        } else {
          plan.refs.push(toRef(d, null));
          plan.summary.inserts++;
        }
      }
      // 3) stored refs no desired source maps to -> delete after the upserts.
      for (const [si, s] of stored.entries()) {
        if (!usedStored.has(si)) plan.deleteIds.push(s.id);
      }
      if (answerChanged(row)) {
        answers.push({
          question_id: qid,
          answer_text: row.proposed.answer_text ?? '',
          certainty: row.proposed.certainty,
          tolerance: row.proposed.tolerance,
          option_ids: [...row.proposed.opts],
        });
      }
    }
    if (answers.length > 0) {
      plan.answerPatches.push({ id, answers });
      plan.summary.answers += answers.length;
    }
  }
  plan.summary.answerPatches = plan.answerPatches.length;
  plan.summary.refs = plan.refs.length;
  plan.summary.deletes = plan.deleteIds.length;
  return plan;
}

function readStoredRefs(db, key) {
  return db
    .prepare(
      `select id, citation_text, description, url, retrieved_at, is_inferred, source_strength from source_refs
       where table_name = 'denomination_answers' and row_id = ? and coalesce(field_name, '') = 'answer' order by id`,
    )
    .all(key);
}

function identityKeys(refs) {
  return (refs ?? []).map(sourceKey).sort();
}

function sameKeys(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function unionKeys(a, b) {
  const ca = new Map();
  const cb = new Map();
  for (const key of a) ca.set(key, (ca.get(key) ?? 0) + 1);
  for (const key of b) cb.set(key, (cb.get(key) ?? 0) + 1);
  const out = [];
  for (const key of new Set([...ca.keys(), ...cb.keys()])) {
    for (let i = 0; i < Math.max(ca.get(key) ?? 0, cb.get(key) ?? 0); i++) out.push(key);
  }
  return out.sort();
}

/**
 * True when the stored source identities are a state this report may apply
 * to: untouched (current), already applied (proposed), or interrupted between
 * the bulk upsert and the delete pass (current ∪ proposed). Anything else
 * means the row changed since the check and the report must be regenerated.
 */
export function storedSourcesCompatible(row, storedRefs) {
  const stored = identityKeys(storedRefs);
  const current = identityKeys(row.current.sources);
  if (sameKeys(stored, current)) return true;
  if (!row.proposed) return false;
  const proposed = identityKeys(row.proposed.sources);
  return sameKeys(stored, proposed) || sameKeys(stored, unionKeys(current, proposed));
}

/** Refuse to apply a report whose rows no longer match the stored state. */
function assertFreshReport(report, db) {
  const ids = report.ids ?? Object.keys(report.denominations ?? {});
  const fresh = loadReviewData(ids, report.scope, db);
  const storedByRow = new Map();
  for (const id of ids) {
    for (const row of report.denominations[id]?.rows ?? []) {
      const now = fresh.denominations[id]?.rows.find((r) => r.qid === row.qid);
      const cur = row.current;
      if (!now || !!now.missing !== !!cur.missing) {
        throw new Error(`stale report: ${id} ${row.qid} changed since check; re-run check`);
      }
      if (!cur.missing && (!sameOpts(now.opts, cur.opts) || now.certainty !== cur.certainty || now.tolerance !== cur.tolerance)) {
        throw new Error(`stale report: ${id} ${row.qid} answer changed since check; re-run check`);
      }
      const key = rowKey(id, row.qid);
      const stored = readStoredRefs(db, key);
      if (!storedSourcesCompatible(row, stored)) {
        throw new Error(`stale report: ${id} ${row.qid} source list changed since check; re-run check`);
      }
      storedByRow.set(key, stored);
    }
  }
  return storedByRow;
}

/**
 * Apply a validated review report: content fixes (answer PATCHes) first, then
 * source-ref writes, then deletes of replaced refs. A dry run plans the same
 * writes without touching the API.
 */
export async function applyReview(report, { dryRun = false, db = openDb(), client } = {}) {
  const storedByRow = assertFreshReport(report, db);
  const plan = buildApplyPlan(report, storedByRow);
  const s = plan.summary;
  const base = { ok: true, answerPatches: s.answerPatches, answers: s.answers, refs: s.refs, inserts: s.inserts, updates: s.updates, deletes: s.deletes };
  if (dryRun) return { ...base, dryRun: true };
  if (client === undefined) {
    const { baseUrl, adminCode } = resolveAdminConfig({}, process.env);
    client = createAdminClient({ baseUrl, adminCode });
  }
  if (plan.answerPatches.length === 0 && plan.refs.length === 0 && plan.deleteIds.length === 0) {
    return { ...base, note: 'nothing to apply' };
  }
  const applied = { answersPatched: 0, denominationsPatched: 0, inserted: 0, updated: 0, skipped: 0, deleted: 0 };
  for (const p of plan.answerPatches) {
    const res = await client.request('PATCH', `/api/admin/denominations/${encodeURIComponent(p.id)}`, { answers: p.answers });
    if (!res.ok) {
      const detail = res.error ?? JSON.stringify(res.body);
      const errors = Array.isArray(res.errors) && res.errors.length > 0 ? ` errors=${JSON.stringify(res.errors.slice(0, 3))}` : '';
      throw new Error(`answer PATCH failed for ${p.id} (${p.answers.length} row(s); ${applied.denominationsPatched} denomination(s) already patched): ${detail}${errors}`);
    }
    applied.denominationsPatched++;
    applied.answersPatched += p.answers.length;
  }
  for (let i = 0; i < plan.refs.length; i += 500) {
    const refs = plan.refs.slice(i, i + 500);
    const res = await client.request('POST', '/api/admin/source-refs/bulk', { refs });
    if (!res.ok) throw new Error(`bulk source write failed (${refs.length} row(s)): ${res.error ?? JSON.stringify(res.body)}`);
    const body = res.body ?? {};
    if (Array.isArray(body.rejected) && body.rejected.length > 0) {
      throw new Error(`bulk source write rejected ${body.rejected.length} row(s): ${JSON.stringify(body.rejected.slice(0, 3))}`);
    }
    applied.inserted += body.inserted ?? 0;
    applied.updated += body.updated ?? 0;
    applied.skipped += body.skipped ?? 0;
  }
  for (const id of plan.deleteIds) {
    const res = await client.request('DELETE', `/api/admin/source-refs/${id}`);
    if (!res.ok) throw new Error(`source delete failed for ref ${id}: ${res.error ?? JSON.stringify(res.body)}`);
    applied.deleted++;
  }
  return { ...base, applied };
}

/* ------------------------------------------------------------------ CLI */

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const arg = (name, def) => {
    const i = argv.indexOf('--' + name);
    return i >= 0 ? argv[i + 1] : def;
  };
  const allArgs = (name) => {
    const out = [];
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === '--' + name && i + 1 < argv.length) {
        out.push(argv[i + 1]);
        i++;
      }
    }
    return out;
  };
  const flag = (name) => argv.includes('--' + name);
  if (!cmd || !['prompt', 'check', 'apply', 'summary'].includes(cmd)) {
    console.error('usage: review-batch.mjs prompt|check|apply|summary --ids DENOM_016,DENOM_017 --scope quick [--out file] [--group-size N] [--out-dir dir] [--reply file] [--report file[,more.json]] [--dry-run]');
    process.exit(2);
  }
  if (cmd === 'prompt') {
    const ids = parseIds(arg('ids'));
    const scope = arg('scope', 'quick');
    const groupSizeRaw = arg('group-size');
    if (groupSizeRaw !== undefined) {
      if (arg('out')) {
        console.error('--group-size writes one prompt per group; use --out-dir, not --out');
        process.exit(2);
      }
      const chunks = groupIds(ids, groupSizeRaw);
      const outDir = arg('out-dir') ?? join(REVIEW_DIR, 'prompts');
      mkdirSync(outDir, { recursive: true });
      const manifestPath = arg('manifest') ?? join(outDir, `review-prompts-${scope}.json`);
      const entries = [];
      let totalChars = 0;
      for (const [i, chunk] of chunks.entries()) {
        const data = loadReviewData(chunk, scope);
        const text = buildReviewPrompt(chunk, scope, data);
        totalChars += text.length;
        const tag = String(i + 1).padStart(2, '0');
        const stem = `${scope}-${tag}-${chunk[0]}-${chunk[chunk.length - 1]}`;
        const promptPath = join(outDir, `review-${stem}.txt`);
        writeFileSync(promptPath, text);
        entries.push({
          index: i + 1,
          ids: chunk,
          promptPath,
          replyPath: join(outDir, `reply-${stem}.json`),
          reportPath: join(REVIEW_DIR, `review-${chunk.join('_')}-${scope}.json`),
          chars: text.length,
          tokensEst: Math.round(text.length / 4.5),
        });
      }
      writeFileSync(manifestPath, JSON.stringify({ scope, groupSize: Number(groupSizeRaw), ids, chunks: entries }, null, 2));
      console.log(`review prompts written: ${entries.length} file(s) for ${ids.length} denomination(s), ${totalChars} chars (~${Math.round(totalChars / 4.5)} tokens est.)`);
      for (const e of entries) console.log(`  ${e.index}. ${e.ids.join(', ')} -> ${e.promptPath} (~${e.tokensEst} tokens)`);
      console.log(`manifest: ${manifestPath}`);
      return;
    }
    const data = loadReviewData(ids, scope);
    const text = buildReviewPrompt(ids, scope, data);
    const out = arg('out');
    if (out) {
      writeFileSync(out, text);
      console.log(`review prompt written: ${out} (${text.length} chars, ~${Math.round(text.length / 4.5)} tokens est.) for ${ids.join(', ')} / ${scope}`);
    } else {
      process.stdout.write(text);
    }
    return;
  }
  if (cmd === 'check') {
    const ids = parseIds(arg('ids'));
    const scope = arg('scope', 'quick');
    const replyFile = arg('reply');
    const out = arg('out');
    if (!replyFile) {
      console.error('check requires --reply file');
      process.exit(2);
    }
    const data = loadReviewData(ids, scope);
    const raw = readFileSync(replyFile, 'utf8').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    let reply;
    try {
      reply = JSON.parse(raw);
    } catch (err) {
      console.error(`INVALID review reply: JSON parse failed: ${err.message}`);
      process.exit(1);
      return;
    }
    const v = validateReviewReply(reply, ids, data);
    if (!v.ok) {
      console.error(`INVALID review reply (${v.errors.length} error(s)):\n- ` + v.errors.slice(0, 60).join('\n- '));
      process.exit(1);
      return;
    }
    const report = buildReport(ids, scope, data, v.parsed);
    const reportPath = out ?? join(REVIEW_DIR, `review-${ids.join('_')}-${scope}.json`);
    mkdirSync(dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`VALID review report written: ${reportPath}`);
    console.log(`rows=${report.summary.rows} passAll=${report.summary.passAll} flagged=${report.summary.flaggedRows} ${Object.entries(report.summary.flags).map(([k, n]) => k + '=' + n).join(' ')}`);
    console.log(formatSummary([report]).split('\n').slice(1).join('\n'));
    return;
  }
  if (cmd === 'apply') {
    const files = allArgs('report').flatMap((v) => String(v ?? '').split(',')).map((s) => s.trim()).filter(Boolean);
    if (files.length === 0) {
      console.error('apply requires --report file[,more.json]');
      process.exit(2);
    }
    for (const file of files) {
      const report = JSON.parse(readFileSync(file, 'utf8'));
      const res = await applyReview(report, { dryRun: flag('dry-run') });
      console.log(JSON.stringify({ report: file, ...res }));
      if (!res.ok) process.exit(1);
    }
    return;
  }
  if (cmd === 'summary') {
    const files = allArgs('report').flatMap((v) => String(v ?? '').split(',')).map((s) => s.trim()).filter(Boolean);
    if (files.length === 0) {
      console.error('summary requires --report file[,more.json]');
      process.exit(2);
    }
    const reports = files.map((f) => JSON.parse(readFileSync(f, 'utf8')));
    console.log(formatSummary(reports));
    return;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.stack ?? String(err));
    process.exit(1);
  });
}
