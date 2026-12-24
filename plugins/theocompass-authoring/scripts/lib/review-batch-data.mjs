import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseEvidencePack } from '../evidence-pack.mjs';
import { ROOT, words, clip } from './authoring-script-common.mjs';
export { ROOT };
export const D1_DIR = join(ROOT, 'theocompass-api/.wrangler/state/v3/d1/miniflare-D1DatabaseObject');
export const PACK_DIR = join(ROOT, 'docs/evidence-packs');
export const AUTHORING_DIR = join(ROOT, '.theocompass/authoring');
export const REVIEW_DIR = join(ROOT, '.theocompass/reviews');
export const CERT = { N: 'Not Sure', L: 'Leaning', P: 'Pretty Sure', C: 'Certain' };
export const TOL = { S: 'Salvation issue', O: 'Opposed', D: 'Discerning', H: 'Charitable', E: 'Extremely Accepting' };
export const REVIEW_FLAGS = ['F', 'S', 'Z', 'C', 'I', 'R'];
export const OPTION_DISPOSITION_STATUSES = ['held', 'permitted', 'tolerated', 'excluded', 'not_plausible'];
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
export { words, clip };
export const zeroFlags = () => Object.fromEntries(REVIEW_FLAGS.map((f) => [f, 0]));
export const zeroDispositions = () => Object.fromEntries(OPTION_DISPOSITION_STATUSES.map((s) => [s, 0]));
export function openDb() {
  if (process.env.THEOCOMPASS_DB) return new DatabaseSync(process.env.THEOCOMPASS_DB, { readOnly: true });
  if (!existsSync(D1_DIR)) throw new Error('local D1 directory not found: ' + D1_DIR);
  const files = readdirSync(D1_DIR).filter((f) => f.endsWith('.sqlite'));
  if (files.length === 0) throw new Error('no local D1 sqlite file under ' + D1_DIR);
  for (const f of files) {
    try {
      const db = new DatabaseSync(join(D1_DIR, f), { readOnly: true });
      const hasSchema = db.prepare("select 1 from sqlite_master where type = 'table' and name = 'questions'").get();
      if (hasSchema) return db;
      db.close();
    } catch {
    }
  }
  throw new Error('no local D1 sqlite file with the questions table under ' + D1_DIR);
}
export function selectedOptionIds(row, question) {
  if (!row) return [];
  if (typeof row.answer_option_ids === 'string' && row.answer_option_ids.trim() !== '') {
    try {
      const parsed = JSON.parse(row.answer_option_ids);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed.map(String);
    } catch {
    }
  }
  if (row.answer_option_id) return [String(row.answer_option_id)];
  const text = String(row.answer_text ?? '').trim();
  if (text && question) {
    const hits = question.options
      .filter((o) => text === o.answer_text || text.split(', ').includes(o.answer_text))
      .map((o) => o.id);
    if (hits.length > 0) return hits;
  }
  return text ? [text] : [];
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
    const opts = selectedOptionIds(a, q);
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
export function loadFamilyPrecedents(db, id, family, questions) {
  const qids = new Set(questions.map((q) => q.id));
  const qById = new Map(questions.map((q) => [q.id, q]));
  const rows = db
    .prepare(
      `select a.denomination_id, a.question_id, s.answer_option_ids, s.answer_option_id, s.answer_text
       from denomination_answers a
       join denominations d on d.id = a.denomination_id
       left join denomination_selected_options s
         on s.denomination_id = a.denomination_id and s.question_id = a.question_id
       where d.family = ? and a.denomination_id <> ?
       order by a.denomination_id, a.question_id`,
    )
    .all(family, id);
  const byQuestion = new Map();
  for (const row of rows) {
    if (!qids.has(row.question_id)) continue;
    const opts = selectedOptionIds(row, qById.get(row.question_id));
    if (opts.length < 2) continue;
    if (!byQuestion.has(row.question_id)) byQuestion.set(row.question_id, []);
    byQuestion.get(row.question_id).push({ id: row.denomination_id, opts });
  }
  return byQuestion;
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
    const basics = loadDenomBasics(db, id);
    out[id] = { ...basics, ...loadReviewRows(db, id, questions, scope), siblings: loadFamilyPrecedents(db, id, basics.family, questions), questions };
  }
  return { questions, denominations: out };
}
