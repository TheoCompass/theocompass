import {
  openDb, loadReviewData, isValidDescription, DESCRIPTION_MIN_WORDS, DESCRIPTION_MAX_WORDS,
} from './review-batch-data.mjs';
import { createAdminClient, resolveAdminConfig } from '../../lib/admin-client.js';
const rowKey = (id, qid) => `${id}|${qid}`;
const idsOf = (report) => report.ids ?? Object.keys(report.denominations ?? {});
const sorted = (a) => [...(a ?? [])].map(String).sort();
function sameOpts(a, b) {
  const x = sorted(a), y = sorted(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}
function sourceKey(ref) {
  return [ref.citation_text, ref.url ?? '', ref.is_inferred === true || ref.is_inferred === 1 ? 1 : 0, ref.source_strength ?? ''].join('\u0000');
}
function answerChanged(row) {
  const p = row.proposed, c = row.current;
  if (!p) return false;
  if (c.missing) return true;
  return !sameOpts(p.opts, c.opts) || p.certainty !== c.certainty || p.tolerance !== c.tolerance;
}
function toRef(d, storedRef) {
  return {
    table_name: 'denomination_answers', row_id: d.row_id, field_name: 'answer',
    citation_text: d.citation_text, description: d.description, url: d.url,
    retrieved_at: storedRef?.retrieved_at ?? d.retrieved_at, is_inferred: d.is_inferred, source_strength: d.source_strength,
  };
}
export function buildApplyPlan(report, storedByRow) {
  const plan = {
    answerPatches: [], refs: [], deleteIds: [],
    summary: { answerPatches: 0, answers: 0, refs: 0, inserts: 0, updates: 0, deletes: 0 },
  };
  const lookup = (key) => (storedByRow instanceof Map ? storedByRow.get(key) ?? [] : storedByRow?.[key] ?? []);
  for (const id of idsOf(report)) {
    const answers = [];
    for (const row of report.denominations[id]?.rows ?? []) {
      const qid = row.qid, key = rowKey(id, qid);
      const desiredRaw = row.proposed ? row.proposed.sources : row.current.sources;
      const descs = row.descriptions ?? [];
      if (!Array.isArray(desiredRaw)) throw new Error(`report row ${id} ${qid} has no source list`);
      if (descs.length !== desiredRaw.length) throw new Error(`report row ${id} ${qid}: ${descs.length} description(s) for ${desiredRaw.length} source(s)`);
      const desired = desiredRaw.map((s, i) => {
        const description = String(descs[i]?.description ?? '').trim();
        if (!isValidDescription(description)) {
          throw new Error(`invalid description for ${id} ${qid} source ${s.sid ?? s.citation_text}: must be ${DESCRIPTION_MIN_WORDS}–${DESCRIPTION_MAX_WORDS} words`);
        }
        return {
          row_id: key, citation_text: s.citation_text, description, url: s.url ?? '', retrieved_at: s.retrieved_at ?? '',
          is_inferred: s.is_inferred === true || s.is_inferred === 1,
          source_strength: s.source_strength ?? (s.is_inferred ? 'inferred' : 'secondary'),
        };
      });
      const stored = [...lookup(key)], usedStored = new Set(), doneDesired = new Set();
      const findStored = (d, withDescription) => stored.findIndex((s, i) =>
        !usedStored.has(i) && sourceKey(s) === sourceKey(d) && (!withDescription || String(s.description ?? '').trim() === d.description));
      for (const [di, d] of desired.entries()) {
        const si = findStored(d, true);
        if (si >= 0) { usedStored.add(si); doneDesired.add(di); }
      }
      for (const [di, d] of desired.entries()) {
        if (doneDesired.has(di)) continue;
        const si = findStored(d, false);
        if (si >= 0) { usedStored.add(si); plan.refs.push(toRef(d, stored[si])); plan.summary.updates++; }
        else { plan.refs.push(toRef(d, null)); plan.summary.inserts++; }
      }
      for (const [si, s] of stored.entries()) if (!usedStored.has(si)) plan.deleteIds.push(s.id);
      if (answerChanged(row)) {
        answers.push({
          question_id: qid, answer_text: row.proposed.answer_text ?? '', certainty: row.proposed.certainty,
          tolerance: row.proposed.tolerance, option_ids: [...row.proposed.opts],
        });
      }
    }
    if (answers.length > 0) { plan.answerPatches.push({ id, answers }); plan.summary.answers += answers.length; }
  }
  plan.summary.answerPatches = plan.answerPatches.length;
  plan.summary.refs = plan.refs.length;
  plan.summary.deletes = plan.deleteIds.length;
  return plan;
}
function readStoredRefs(db, key) {
  return db.prepare(
    `select id, citation_text, description, url, retrieved_at, is_inferred, source_strength from source_refs
     where table_name = 'denomination_answers' and row_id = ? and coalesce(field_name, '') = 'answer' order by id`,
  ).all(key);
}
const identityKeys = (refs) => (refs ?? []).map(sourceKey).sort();
const sameKeys = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
function unionKeys(a, b) {
  const ca = new Map(), cb = new Map();
  for (const key of a) ca.set(key, (ca.get(key) ?? 0) + 1);
  for (const key of b) cb.set(key, (cb.get(key) ?? 0) + 1);
  const out = [];
  for (const key of new Set([...ca.keys(), ...cb.keys()])) {
    for (let i = 0; i < Math.max(ca.get(key) ?? 0, cb.get(key) ?? 0); i++) out.push(key);
  }
  return out.sort();
}
export function storedSourcesCompatible(row, storedRefs) {
  const stored = identityKeys(storedRefs), current = identityKeys(row.current.sources);
  if (sameKeys(stored, current)) return true;
  if (!row.proposed) return false;
  const proposed = identityKeys(row.proposed.sources);
  return sameKeys(stored, proposed) || sameKeys(stored, unionKeys(current, proposed));
}
function assertFreshReport(report, db) {
  const ids = idsOf(report);
  const fresh = loadReviewData(ids, report.scope, db);
  const storedByRow = new Map();
  for (const id of ids) {
    for (const row of report.denominations[id]?.rows ?? []) {
      const now = fresh.denominations[id]?.rows.find((r) => r.qid === row.qid);
      const cur = row.current;
      if (!now || !!now.missing !== !!cur.missing) throw new Error(`stale report: ${id} ${row.qid} changed since check; re-run check`);
      if (!cur.missing && (!sameOpts(now.opts, cur.opts) || now.certainty !== cur.certainty || now.tolerance !== cur.tolerance)) {
        throw new Error(`stale report: ${id} ${row.qid} answer changed since check; re-run check`);
      }
      const key = rowKey(id, row.qid), stored = readStoredRefs(db, key);
      if (!storedSourcesCompatible(row, stored)) throw new Error(`stale report: ${id} ${row.qid} source list changed since check; re-run check`);
      storedByRow.set(key, stored);
    }
  }
  return storedByRow;
}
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
  if (plan.answerPatches.length === 0 && plan.refs.length === 0 && plan.deleteIds.length === 0) return { ...base, note: 'nothing to apply' };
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
    if (Array.isArray(body.rejected) && body.rejected.length > 0) throw new Error(`bulk source write rejected ${body.rejected.length} row(s): ${JSON.stringify(body.rejected.slice(0, 3))}`);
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
