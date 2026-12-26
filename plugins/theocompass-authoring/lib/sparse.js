import { isDeepStrictEqual } from 'node:util';
import { isCitableSource } from '../../../shared/rules/provenance.js';
import { AUTHORING_LIMITS } from '../../../shared/rules/authoring.js';
import { OPTION_FIELDS, isNewOptionId, optionPlaceholderOrder } from './mode.js';
export const AUTO_KEEP_RATIONALE = 'No change proposed; the current value is kept.';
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
    const hasHiddenRow =
      record?.hidden_dimensions !== null &&
      record?.hidden_dimensions !== undefined &&
      typeof record.hidden_dimensions === 'object';
    return {
      hidden: hasHiddenRow ? record?.hidden_dimensions?.[axis] ?? 'N/A' : 'N/A',
      scoring: (Array.isArray(record?.options) ? record.options : []).map((option) => ({
        option_id: option.id,
        score: hasHiddenRow ? option?.scoring?.[axis] ?? 'N/A' : 'N/A',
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
function defaultScore(kind, hasEvidence) {
  if (kind === 'change') return 5;
  return hasEvidence ? 3 : 1;
}
function proposalNumber(score, kind, hasEvidence) {
  return Number.isInteger(score) ? score : defaultScore(kind, hasEvidence);
}
function materializeQuestionContentGeneration(brief, proposals) {
  const errors = [];
  const items = [];
  const record = brief.record ?? {};
  const beforeText = record.full_text ?? '';
  const seen = new Set();
  const placeholders = new Map();
  let hasQuestionText = false;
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
    const lower = target.toLowerCase();
    if (seen.has(lower)) {
      errors.push(`${where}.target "${target}" is proposed more than once.`);
      return;
    }
    seen.add(lower);
    if (!Object.prototype.hasOwnProperty.call(raw, 'value') || raw.value === undefined) {
      errors.push(`${where} (${target}) must carry a value: generation creates new data and has no current value to keep.`);
      return;
    }
    const value = raw.value;
    let before;
    let kind;
    if (target === 'question:text') {
      hasQuestionText = true;
      if (typeof value !== 'string' || value.trim() === '') {
        errors.push(`${where} (question:text) value must be a non-empty string.`);
        return;
      }
      before = beforeText;
      kind = isDeepStrictEqual(before, value.trim()) ? 'keep' : 'change';
    } else {
      const [head, optionId, field] = target.split(':');
      if (head !== 'option' || !isNewOptionId(optionId) || !OPTION_FIELDS.includes(field) || target.split(':').length !== 3) {
        errors.push(`${where}.target "${target}" is not a target of this generation: use question:text or option:new1..newN:<answer_text|description|theological_label>.`);
        return;
      }
      if (typeof value !== 'string') {
        errors.push(`${where} (${target}) value must be a string.`);
        return;
      }
      if (field !== 'description' && value.trim() === '') {
        errors.push(`${where} (${target}) value must not be empty.`);
        return;
      }
      before = null;
      kind = 'change';
      if (!placeholders.has(optionId)) placeholders.set(optionId, new Set());
      placeholders.get(optionId).add(field);
    }
    const sources = Array.isArray(raw.sources) ? raw.sources : [];
    const hasEvidence = sources.some(isCitableSource);
    const rationale = typeof raw.rationale === 'string' ? raw.rationale.trim() : '';
    if (rationale === '') {
      errors.push(`proposals for ${target} need a rationale (≤50 words: what was checked and why the value is right); generation proposals are never auto-kept silently.`);
      return;
    }
    items.push({
      key: target,
      target,
      label: typeof raw.label === 'string' && raw.label.trim() !== '' ? raw.label.trim() : target,
      kind,
      score: proposalNumber(raw.score, kind, hasEvidence),
      before,
      value,
      rationale,
      sources,
    });
  });
  if (!hasQuestionText) {
    errors.push('proposals for a question-content generation must include question:text (the question wording).');
  }
  const ids = [...placeholders.keys()].sort((a, b) => optionPlaceholderOrder(a) - optionPlaceholderOrder(b));
  const orders = ids.map((optionId) => optionPlaceholderOrder(optionId));
  if (orders.some((order, index) => order !== index + 1)) {
    errors.push(`generated option ids must be consecutive new1..newN with no gaps or reordering (got ${ids.join(', ') || 'none'}).`);
  }
  if (ids.length < AUTHORING_LIMITS.optionMinCount) {
    errors.push(`generation must propose at least ${AUTHORING_LIMITS.optionMinCount} options (new1..newN); got ${ids.length}.`);
  }
  for (const optionId of ids) {
    const fields = placeholders.get(optionId);
    const missing = OPTION_FIELDS.filter((field) => !fields.has(field));
    if (missing.length > 0) {
      errors.push(`generated option ${optionId} is missing ${missing.map((field) => `option:${optionId}:${field}`).join(', ')}.`);
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, items, proposed: items.length };
}
export function materializeSparseItems(brief, proposals) {
  if (!Array.isArray(proposals) || proposals.length === 0) {
    return { ok: false, errors: ['proposals must be a non-empty array of {target, value?, rationale?, sources?, score?, label?}.'] };
  }
  if (brief?.phase === 'question-content' && brief?.mode === 'generate') {
    return materializeQuestionContentGeneration(brief, proposals);
  }
  const targets = Array.isArray(brief?.targets) ? brief.targets : [];
  const required = new Set(Array.isArray(brief?.generation_targets) ? brief.generation_targets : []);
  const requiredPresent = new Set();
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
    if (required.has(canonical) && (!Object.prototype.hasOwnProperty.call(raw, 'value') || raw.value === undefined)) {
      errors.push(`${where} (${canonical}) is new generated data, so it must carry a value; generation cannot keep a current value.`);
      return;
    }
    chosen.set(lower, raw);
    if (required.has(canonical)) requiredPresent.add(canonical);
  });
  for (const target of required) {
    if (!requiredPresent.has(target)) {
      errors.push(`generation must propose every new-data target explicitly; missing ${target}.`);
    }
  }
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
    const isNewData = required.has(target);
    const kind = isNewData ? 'change' : isDeepStrictEqual(before, value) ? 'keep' : 'change';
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
      score: proposalNumber(proposal.score, kind, hasEvidence),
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
