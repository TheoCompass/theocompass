/**
 * Sparse save protocol: the model lists ONLY the targets that change or that
 * carry evidence; every other target of the review brief is materialised as an
 * automatic "keep" from the current record in the cached brief. The result is
 * still the same complete checklist the reviewer sees and the apply path
 * expects — nothing is omitted from the review, it just costs no model output.
 *
 * Pure data helpers: no I/O lives here.
 *
 * @module theocompass-authoring/sparse
 */

import { isDeepStrictEqual } from 'node:util';
import { isCitableSource } from '../../../shared/rules/provenance.js';

/** Default rationale for a target the model did not mention at all. */
export const AUTO_KEEP_RATIONALE = 'No change proposed; the current value is kept.';

/**
 * The current value of one target, read from the brief's record shape.
 * @param {string} phase Authoring phase.
 * @param {any} record `brief.record` of the cached brief.
 * @param {string} target Checklist target.
 * @returns {any} The current value; null when the target has none.
 */
export function briefTargetValue(phase, record, target) {
  if (phase === 'question-content') {
    if (target === 'question:text') return record?.full_text ?? '';
    const [head, optionId, field] = String(target).split(':');
    if (head !== 'option') return null;
    const option = (Array.isArray(record?.options) ? record.options : []).find((o) => o.id === optionId);
    if (!option) return null;
    return option[field] ?? '';
  }
  if (phase === 'question-hidden') {
    const [head, axis] = String(target).split(':');
    if (head !== 'axis') return null;
    return {
      hidden: record?.hidden_dimensions?.[axis] ?? 'N/A',
      scoring: (Array.isArray(record?.options) ? record.options : []).map((option) => ({
        option_id: option.id,
        score: option?.scoring?.[axis] ?? 'N/A',
      })),
    };
  }
  if (phase === 'denomination-data') {
    const parts = String(target).split(':');
    if (parts[0] === 'denomination' && parts.length === 2) {
      return record?.denomination?.[parts[1]] ?? null;
    }
    if (parts[0] === 'answer' && parts.length === 3) {
      const answer = (Array.isArray(record?.answers) ? record.answers : []).find(
        (a) => a.question_id === parts[1],
      );
      if (answer && Object.prototype.hasOwnProperty.call(answer, parts[2])) return answer[parts[2]];
      return parts[2] === 'option_ids' ? [] : '';
    }
  }
  return null;
}

/** Default review-attention score for a materialised item. */
function defaultScore(kind, hasEvidence) {
  if (kind === 'change') return 5;
  return hasEvidence ? 3 : 1;
}

/**
 * Expand sparse proposals into a complete raw item list covering every target
 * of the brief. Each proposal may omit `value` to keep the current value while
 * attaching evidence (a citation-only proposal). A proposal whose value equals
 * the current value becomes a `keep` item; an unmentioned target becomes an
 * automatic `keep` item with a default rationale and a low score.
 *
 * @param {{phase: string, record: any, targets: string[]}} brief Cached brief.
 * @param {unknown} proposals Sparse proposals from the model.
 * @returns {{ok: true, items: object[], proposed: number} | {ok: false, errors: string[]}}
 */
export function materializeSparseItems(brief, proposals) {
  if (!Array.isArray(proposals) || proposals.length === 0) {
    return { ok: false, errors: ['proposals must be a non-empty array of {target, value?, rationale?, sources?, score?, label?}.'] };
  }
  const targets = Array.isArray(brief?.targets) ? brief.targets : [];
  if (targets.length === 0) {
    return { ok: false, errors: ['the cached brief has no targets; call tc_authoring_context first.'] };
  }
  const byLower = new Map(targets.map((target) => [target.toLowerCase(), target]));
  const chosen = new Map();
  const errors = [];
  proposals.forEach((raw, index) => {
    const where = `proposals[${index}]`;
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(`${where} must be an object.`);
      return;
    }
    const target = typeof raw.target === 'string' ? raw.target.trim() : '';
    if (target === '') {
      errors.push(`${where}.target must be a non-empty string.`);
      return;
    }
    const canonical = byLower.get(target.toLowerCase());
    if (canonical === undefined) {
      errors.push(`${where}.target "${target}" is not a target of this task scope.`);
      return;
    }
    const lower = canonical.toLowerCase();
    if (chosen.has(lower)) {
      errors.push(`${where}.target "${canonical}" is proposed more than once.`);
      return;
    }
    chosen.set(lower, raw);
  });
  if (errors.length > 0) return { ok: false, errors };

  const items = [];
  for (const target of targets) {
    const before = briefTargetValue(brief.phase, brief.record, target);
    const proposal = chosen.get(target.toLowerCase());
    if (proposal === undefined) {
      items.push({
        key: target,
        target,
        label: target,
        kind: 'keep',
        score: defaultScore('keep', false),
        before,
        value: before,
        rationale: AUTO_KEEP_RATIONALE,
        sources: [],
        auto: true,
      });
      continue;
    }
    const hasValue = Object.prototype.hasOwnProperty.call(proposal, 'value') && proposal.value !== undefined;
    const value = hasValue ? proposal.value : before;
    const kind = isDeepStrictEqual(before, value) ? 'keep' : 'change';
    const sources = Array.isArray(proposal.sources) ? proposal.sources : [];
    const hasEvidence = sources.some(isCitableSource);
    let rationale = typeof proposal.rationale === 'string' ? proposal.rationale.trim() : '';
    if (rationale === '') {
      if (kind === 'change') {
        errors.push(`proposals for ${target} change the value, so they need a rationale (≤50 words: what was checked and why the new value is right).`);
        continue;
      }
      rationale = hasEvidence
        ? 'Current value retained; evidence supplied and checked.'
        : 'No change proposed; the current value is kept.';
    }
    const item = {
      key: target,
      target,
      label: typeof proposal.label === 'string' && proposal.label.trim() !== '' ? proposal.label.trim() : target,
      kind,
      score: Number.isInteger(proposal.score) ? proposal.score : defaultScore(kind, hasEvidence),
      before,
      value,
      rationale,
      sources,
    };
    items.push(item);
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, items, proposed: chosen.size };
}
