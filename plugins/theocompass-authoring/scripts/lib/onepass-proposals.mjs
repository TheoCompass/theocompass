import { words } from './authoring-script-common.mjs';
export function rowToProposals(row, question) {
  const silent = row.opts.length === 0;
  const text = silent
    ? ''
    : question.options.filter((o) => row.opts.includes(o.id)).map((o) => o.answer_text).join(', ');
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
