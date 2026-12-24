import { selectedOptionIds } from './review-batch-data.mjs';
export function auditQuickRows(db, ids) {
  const questions = db.prepare('select id, full_text, include_quick, display_order_quick from questions where include_quick = 1 order by display_order_quick, id').all();
  const qById = new Map(questions.map((q) => [q.id, {
    ...q, options: db.prepare('select id, answer_text from answer_options where question_id = ? order by id').all(q.id),
  }]));
  const denoms = db.prepare('select id, name, family from denominations order by id').all();
  const denomById = new Map(denoms.map((d) => [d.id, d]));
  const wanted = ids?.length ? new Set(ids) : null;
  const answers = db.prepare(
    `select a.denomination_id, a.question_id, a.certainty, a.tolerance,
            s.answer_option_ids, s.answer_option_id, s.answer_text
     from denomination_answers a
     join questions q on q.id = a.question_id
     left join denomination_selected_options s on s.denomination_id = a.denomination_id and s.question_id = a.question_id
     where q.include_quick = 1 order by a.denomination_id, a.question_id`,
  ).all();
  const refRows = db.prepare(
    `select row_id, citation_text, description, url, is_inferred, source_strength from source_refs
     where table_name = 'denomination_answers' and coalesce(field_name, '') = 'answer' order by id`,
  ).all();
  const push = (map, key, value) => { if (!map.has(key)) map.set(key, []); map.get(key).push(value); };
  const refsByRow = new Map();
  for (const ref of refRows) push(refsByRow, ref.row_id, ref);
  const byFamilyQuestion = new Map(), parsed = [];
  for (const a of answers) {
    const q = qById.get(a.question_id);
    if (!q) continue;
    const opts = selectedOptionIds(a, q);
    parsed.push({ ...a, opts, question: q });
    push(byFamilyQuestion, `${denomById.get(a.denomination_id)?.family ?? ''}|${a.question_id}`, { id: a.denomination_id, opts });
  }
  const issues = [];
  let rows = 0;
  for (const row of parsed) {
    if (wanted && !wanted.has(row.denomination_id)) continue;
    rows++;
    if (row.opts.length !== 1) continue;
    const d = denomById.get(row.denomination_id);
    const rowRefs = refsByRow.get(`${row.denomination_id}|${row.question_id}`) ?? [];
    const real = rowRefs.filter((r) => !(r.is_inferred === true || r.is_inferred === 1));
    const distinct = new Set(real.map((r) => `${r.citation_text}\u0000${r.url ?? ''}`));
    if (['Discerning', 'Charitable'].includes(row.tolerance) && distinct.size < 2) {
      issues.push({
        kind: 'weak_evidence', id: row.denomination_id, name: d?.name ?? '', qid: row.question_id, opts: row.opts,
        tolerance: row.tolerance, realSources: real.length, distinctDocuments: distinct.size,
        sources: rowRefs.map((r) => ({ citation: r.citation_text, inferred: r.is_inferred === true || r.is_inferred === 1 })),
        message: `single-option ${row.tolerance} row backed by ${distinct.size} distinct real document(s)`,
      });
    }
    const siblings = (byFamilyQuestion.get(`${d?.family ?? ''}|${row.question_id}`) ?? [])
      .filter((s) => s.id !== row.denomination_id && s.opts.length >= 2 && s.opts.includes(row.opts[0]));
    if (siblings.length > 0) {
      issues.push({
        kind: 'sibling_split', id: row.denomination_id, name: d?.name ?? '', qid: row.question_id, opts: row.opts,
        tolerance: row.tolerance, family: d?.family ?? '', siblings,
        message: `single-option row; same-family sibling(s) split: ${siblings.map((s) => `${s.id}=${s.opts.join('+')}`).join(', ')}`,
      });
    }
  }
  const counts = { weak_evidence: 0, sibling_split: 0 };
  for (const issue of issues) counts[issue.kind]++;
  return { generatedAt: new Date().toISOString(), scope: 'quick', rows, summary: { issues: issues.length, byKind: counts }, issues };
}
