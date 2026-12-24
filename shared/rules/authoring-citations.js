import { CERTAINTY_ORDER, certaintyCapFor, isCitableSource, sourceStrengthOf } from './provenance.js';
import { finding } from './authoring-text.js';
export function silenceKind(certainty, tolerance) {
  const c = String(certainty ?? '').trim();
  const t = String(tolerance ?? '').trim();
  if (c === 'Not Sure' && t === 'Discerning') return 'apathetic';
  if (c === 'Certain' && t === 'Opposed') return 'hostile';
  return null;
}
const ANSWER_EVIDENCE_FIELDS = new Set(['answer_text', 'option_ids']);
const ANSWER_JUDGMENT_FIELDS = new Set(['certainty', 'tolerance']);
function hasSources(item) {
  return Array.isArray(item?.sources) && item.sources.length > 0;
}
export function answerTarget(item) {
  const parts = String(item?.target ?? '').split(':');
  if (parts[0] !== 'answer' || parts.length !== 3 || parts[1] === '' || parts[2] === '') return null;
  return { qid: parts[1], field: parts[2] };
}
export function answerLabelCitationFindings(items) {
  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    const at = answerTarget(item);
    if (at === null || !ANSWER_JUDGMENT_FIELDS.has(at.field) || !hasSources(item)) continue;
    out.push(
      finding(
        'authoring_answer_label_cited',
        `answer:${at.qid}:${at.field}`,
        'error',
        `question ${at.qid} attaches sources to ${at.field}; certainty and tolerance are judgments about the answer and are not cited separately. Cite the answer's items (answer_text or option_ids) instead.`,
      ),
    );
  }
  return out;
}
export function answerCitationFindings(items) {
  const list = Array.isArray(items) ? items : [];
  const rows = new Map();
  for (const item of list) {
    const at = answerTarget(item);
    if (at === null) continue;
    if (!rows.has(at.qid)) rows.set(at.qid, { answered: false, cited: false, certainty: '', tolerance: '' });
    const row = rows.get(at.qid);
    if (at.field === 'answer_text') {
      if (String(item?.value ?? '').trim() !== '') row.answered = true;
    } else if (at.field === 'option_ids') {
      if (Array.isArray(item?.value) && item.value.length > 0) row.answered = true;
    } else if (at.field === 'certainty') {
      row.certainty = String(item?.value ?? '').trim();
    } else if (at.field === 'tolerance') {
      row.tolerance = String(item?.value ?? '').trim();
    } else if (!ANSWER_EVIDENCE_FIELDS.has(at.field)) {
      continue;
    }
    if (ANSWER_EVIDENCE_FIELDS.has(at.field) && Array.isArray(item?.sources) && item.sources.some(isCitableSource)) {
      row.cited = true;
    }
  }
  const out = [];
  for (const [qid, row] of rows) {
    if (row.cited) continue;
    if (row.answered) {
      out.push(
        finding(
          'authoring_answer_uncited',
          `answer:${qid}:answer_text`,
          'error',
          `question ${qid} has an answer but no citation; every answered row must carry at least one citable source on its answer items (answer_text or option_ids).`,
        ),
      );
    } else {
      const kind = silenceKind(row.certainty, row.tolerance);
      if (kind === null) continue;
      out.push(
        finding(
          'authoring_silence_uncited',
          `answer:${qid}:answer_text`,
          'error',
          `question ${qid} is recorded as a ${kind} silence (${row.certainty} + ${row.tolerance}) but has no citation; every silence must carry at least one citable source on its answer items (answer_text or option_ids) explaining why the tradition is silent.`,
        ),
      );
    }
  }
  return out;
}
export function answerCertaintyCapFindings(items) {
  const list = Array.isArray(items) ? items : [];
  const rows = new Map();
  for (const item of list) {
    const at = answerTarget(item);
    if (at === null) continue;
    if (!rows.has(at.qid)) rows.set(at.qid, { answered: false, sources: [], certainty: undefined, tolerance: undefined });
    const row = rows.get(at.qid);
    if (at.field === 'answer_text') {
      if (String(item?.value ?? '').trim() !== '') row.answered = true;
    } else if (at.field === 'option_ids') {
      if (Array.isArray(item?.value) && item.value.length > 0) row.answered = true;
    } else if (at.field === 'certainty') {
      row.certainty = item?.value;
    } else if (at.field === 'tolerance') {
      row.tolerance = item?.value;
    }
    if (ANSWER_EVIDENCE_FIELDS.has(at.field) && Array.isArray(item?.sources)) {
      for (const source of item.sources) if (isCitableSource(source)) row.sources.push(source);
    }
  }
  const out = [];
  for (const [qid, row] of rows) {
    const silent = !row.answered && silenceKind(row.certainty, row.tolerance) !== null;
    if (!row.answered && !silent) continue;
    const cap = certaintyCapFor(row.sources);
    if (cap === null) continue;
    if (typeof row.certainty !== 'string' || !CERTAINTY_ORDER.includes(row.certainty)) continue;
    if (CERTAINTY_ORDER.indexOf(row.certainty) >= CERTAINTY_ORDER.indexOf(cap)) continue;
    const strengths = [...new Set(row.sources.map((source) => sourceStrengthOf(source)))].join(', ');
    out.push(
      finding(
        'authoring_certainty_cap',
        `answer:${qid}:certainty`,
        'error',
        `question ${qid} states certainty "${row.certainty}" but its evidence (${strengths}) supports at most "${cap}"; lower the certainty or cite stronger evidence.`,
      ),
    );
  }
  return out;
}
export function citationFindings(items) {
  const list = Array.isArray(items) ? items : [];
  return [...answerLabelCitationFindings(list), ...answerCitationFindings(list), ...answerCertaintyCapFindings(list)];
}
