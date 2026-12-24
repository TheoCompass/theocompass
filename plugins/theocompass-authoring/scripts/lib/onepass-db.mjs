import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseEvidencePack } from '../evidence-pack.mjs';
import { ROOT, clip } from './authoring-script-common.mjs';
export { ROOT };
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
function dbPath() {
  if (process.env.THEOCOMPASS_DB) return process.env.THEOCOMPASS_DB;
  if (!existsSync(D1_DIR)) throw new Error('local D1 directory not found: ' + D1_DIR);
  const files = readdirSync(D1_DIR).filter((f) => f.endsWith('.sqlite'));
  if (files.length === 0) throw new Error('no local D1 sqlite file under ' + D1_DIR);
  return join(D1_DIR, files[0]);
}
export function openDb() {
  return new DatabaseSync(dbPath(), { readOnly: true });
}
export function parseScope(scope) {
  if (!['quick', 'standard', 'deep'].includes(scope)) throw new Error('scope must be quick|standard|deep');
  return scope;
}
function inScopeWhere(scope) {
  if (scope === 'quick') return 'include_quick = 1';
  if (scope === 'deep') return '1 = 1';
  return '(include_quick = 1 OR include_standard = 1)';
}
export function scopeQuestions(db, scope) {
  const rows = db.prepare(`select id, full_text, display_order_quick from questions where ${inScopeWhere(scope)} order by display_order_quick`).all();
  return rows.map((q) => ({
    id: q.id,
    text: q.full_text,
    options: db.prepare('select id, answer_text from answer_options where question_id = ? order by id').all(q.id),
  }));
}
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
export function reworkTargets(db, id, scope, validQids) {
  const out = new Set(lazySilenceQuestionIds(db, id));
  for (const qid of legacyDirtyQuestionIds(db, id, scope)) out.add(qid);
  return [...out].filter((qid) => validQids(qid));
}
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
export function resolveTargets(db, id, scope, mode, questions, validQids) {
  if (mode === 'rework') return reworkTargets(db, id, scope, validQids);
  if (mode === 'inferred') return inferredTargets(db, id, scope, validQids);
  return questions.map((q) => q.id);
}
export function parsePack(id) {
  const file = join(PACK_DIR, `${id}.md`);
  if (!existsSync(file)) return null;
  const md = readFileSync(file, 'utf8');
  const parsed = parseEvidencePack(md);
  const sources = [...parsed.catalogue.values()].map(
    (s) => `${s.id} [${s.strength}] ${s.citation}${s.authoritativeFor ? ` — ${clip(s.authoritativeFor, 110)}` : ''}`,
  );
  return { status: clip(parsed.status, 260), ident: parsed.ident, sources, parsed };
}
