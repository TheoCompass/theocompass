import { isDeepStrictEqual } from 'node:util';
import { SOURCE_STRENGTHS, isValidSourceDescription } from '../../../shared/rules/provenance.js';
import { COMMENT_MAX, RATIONALE_MAX_WORDS, SCORE_CARD_MIN, SCORE_MAX, SCORE_MIN, rationaleWords } from './checklist-rules.js';
export function normalizeItem(raw, index) {
  const where = `items[${index}]`;
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: `${where} must be an object.` };
  }
  const record = /** @type {Record<string, unknown>} */ (raw);
  const key = typeof record.key === 'string' && record.key.trim() !== '' ? record.key.trim() : null;
  const target = typeof record.target === 'string' && record.target.trim() !== '' ? record.target.trim() : null;
  if (key === null) return { ok: false, error: `${where}.key must be a non-empty string.` };
  if (key.length > 160) return { ok: false, error: `${where}.key is longer than 160 characters.` };
  if (target === null) return { ok: false, error: `${where}.target must be a non-empty string.` };
  const rationale = typeof record.rationale === 'string' ? record.rationale.trim() : '';
  if (rationale === '') {
    return {
      ok: false,
      error: `${where} (${key}) needs a non-empty rationale explaining why the value is kept or changed.`,
    };
  }
  const words = rationaleWords(rationale);
  if (words > RATIONALE_MAX_WORDS) {
    return {
      ok: false,
      error: `${where} (${key}) rationale is ${words} words; keep it to ${RATIONALE_MAX_WORDS} words or fewer (what was checked and why the value is right).`,
    };
  }
  if (!('value' in record) || record.value === undefined) {
    return { ok: false, error: `${where} (${key}) needs a value.` };
  }
  try {
    JSON.stringify(record.value);
  } catch {
    return { ok: false, error: `${where} (${key}) value is not JSON-serializable.` };
  }
  const before = record.before === undefined ? null : record.before;
  let kind = record.kind === undefined ? null : String(record.kind).trim().toLowerCase();
  if (kind !== null && kind !== 'change' && kind !== 'keep') {
    return { ok: false, error: `${where} (${key}).kind must be "change" or "keep".` };
  }
  if (kind === null) kind = isDeepStrictEqual(before, record.value) ? 'keep' : 'change';
  if (kind === 'keep' && !isDeepStrictEqual(before, record.value)) {
    return {
      ok: false,
      error: `${where} (${key}) is a "keep" item, so value must equal before (the current value).`,
    };
  }
  const score = record.score;
  if (!Number.isInteger(score) || score < SCORE_MIN || score > SCORE_MAX) {
    return {
      ok: false,
      error: `${where} (${key}).score must be an integer from ${SCORE_MIN} to ${SCORE_MAX} — how closely the reviewer should read this piece (higher = more attention).`,
    };
  }
  const sources = normalizeSources(record.sources);
  if (sources === null) {
    return {
      ok: false,
      error: `${where} (${key}).sources must be an array of strings, {title, url} objects, or {title, inferred: true} objects.`,
    };
  }
  const label = typeof record.label === 'string' && record.label.trim() !== '' ? record.label.trim() : target;
  return {
    ok: true,
    item: {
      key,
      target,
      label,
      kind,
      score,
      before,
      value: record.value,
      rationale,
      sources,
      decision: 'pending',
      appliedAt: null,
      comment: '',
    },
  };
}
export function normalizeSources(raw) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const entry of raw) {
    if (typeof entry === 'string') {
      const title = entry.trim();
      if (title === '') return null;
      out.push({ title });
      continue;
    }
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const { title, url, inferred, strength, description } = /** @type {Record<string, unknown>} */ (entry);
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const cleanUrl = typeof url === 'string' ? url.trim() : '';
    let cleanDescription;
    if (description !== undefined && description !== null) {
      if (typeof description !== 'string') return null;
      cleanDescription = description.trim();
      if (cleanDescription !== '' && !isValidSourceDescription(cleanDescription)) return null;
    }
    if (strength !== undefined && strength !== null && !SOURCE_STRENGTHS.includes(/** @type {string} */ (strength))) {
      return null;
    }
    if (inferred === true) {
      if (cleanTitle === '' || cleanUrl !== '') return null;
      if (strength !== undefined && strength !== null && strength !== 'inferred') return null;
      out.push(cleanDescription ? { title: cleanTitle, inferred: true, description: cleanDescription } : { title: cleanTitle, inferred: true });
      continue;
    }
    if (inferred !== undefined && inferred !== false) return null;
    if (cleanTitle === '' && cleanUrl === '') return null;
    if (cleanUrl !== '' && !/^https?:\/\//i.test(cleanUrl)) return null;
    if (strength === 'inferred') return null;
    const written = cleanUrl === '' ? { title: cleanTitle } : { title: cleanTitle || cleanUrl, url: cleanUrl };
    written.strength = typeof strength === 'string' ? strength : 'secondary';
    if (cleanDescription) written.description = cleanDescription;
    out.push(written);
  }
  return out;
}
export function normalizeItems(rawItems) {
  if (!Array.isArray(rawItems)) {
    return { ok: false, errors: ['items must be an array.'] };
  }
  if (rawItems.length === 0) {
    return { ok: false, errors: ['items must not be empty: list every piece of data in scope.'] };
  }
  const items = [];
  const errors = [];
  const seen = new Set();
  rawItems.forEach((raw, index) => {
    const result = normalizeItem(raw, index);
    if (!result.ok) {
      errors.push(result.error);
      return;
    }
    if (seen.has(result.item.key)) {
      errors.push(`items[${index}]: duplicate key "${result.item.key}".`);
      return;
    }
    seen.add(result.item.key);
    items.push(result.item);
  });
  return errors.length > 0 ? { ok: false, errors } : { ok: true, items };
}
function readReviewerValue(raw) {
  const normalizeDecision = (value) => {
    if (typeof value !== 'string') return null;
    const decision = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
    return decision === 'implement' || decision === 'not_implement' || decision === 'pending' ? decision : null;
  };
  if (typeof raw === 'string') {
    const decision = normalizeDecision(raw);
    return decision === null
      ? { ok: false, error: 'must be "implement", "not_implement" or "pending".' }
      : { ok: true, decision };
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'must be "implement", "not_implement" or "pending", or {decision?, comment?}.' };
  }
  const record = /** @type {Record<string, unknown>} */ (raw);
  const out = {};
  if (record.decision !== undefined) {
    const decision = normalizeDecision(record.decision);
    if (decision === null) {
      return { ok: false, error: 'decision must be "implement", "not_implement" or "pending".' };
    }
    out.decision = decision;
  }
  if (record.comment !== undefined) {
    if (typeof record.comment !== 'string') return { ok: false, error: 'comment must be a string.' };
    const comment = record.comment.trim();
    if (comment.length > COMMENT_MAX) {
      return { ok: false, error: `comment is longer than ${COMMENT_MAX} characters.` };
    }
    out.comment = comment;
  }
  if (out.decision === undefined && out.comment === undefined) {
    return { ok: false, error: 'needs a decision and/or a comment.' };
  }
  return { ok: true, ...out };
}
export function applyDecisions(items, decisions) {
  if (decisions === null || typeof decisions !== 'object' || Array.isArray(decisions)) {
    return {
      ok: false,
      errors: ['decisions must be an object mapping item keys to a decision or {decision?, comment?}.'],
    };
  }
  const errors = [];
  const values = new Map();
  const byKey = new Map(items.map((item) => [item.key, item]));
  for (const [key, raw] of Object.entries(decisions)) {
    if (!byKey.has(key)) {
      errors.push(`unknown item key "${key}".`);
      continue;
    }
    const parsed = readReviewerValue(raw);
    if (!parsed.ok) {
      errors.push(`value for "${key}" ${parsed.error}`);
      continue;
    }
    values.set(key, parsed);
  }
  if (errors.length > 0) return { ok: false, errors };
  const next = items.map((item) => {
    if (!Object.prototype.hasOwnProperty.call(decisions, item.key)) return item;
    const value = values.get(item.key);
    let updated = { ...item };
    if (value.comment !== undefined) updated.comment = value.comment;
    if (value.decision !== undefined && value.decision !== item.decision) {
      updated = {
        ...updated,
        decision: value.decision,
        appliedAt: value.decision === 'implement' ? item.appliedAt ?? null : null,
      };
    }
    return updated;
  });
  return { ok: true, items: next };
}
export function summarize(items) {
  const summary = { pending: 0, implement: 0, not_implement: 0, applied: 0, keep: 0, change: 0 };
  for (const item of items) {
    if (item.kind === 'keep') summary.keep += 1;
    else summary.change += 1;
    if (item.decision === 'implement') summary.implement += 1;
    else if (item.decision === 'not_implement') summary.not_implement += 1;
    else summary.pending += 1;
    if (item.decision === 'implement' && item.appliedAt) summary.applied += 1;
  }
  return summary;
}
export function approvedUnapplied(items) {
  return items.filter((item) => item.decision === 'implement' && !item.appliedAt);
}
export function scoreBuckets(items) {
  const out = { low: 0, medium: 0, high: 0, unscored: 0 };
  for (const item of items) {
    if (!Number.isInteger(item.score)) out.unscored += 1;
    else if (item.score >= SCORE_CARD_MIN) out.high += 1;
    else if (item.score >= 4) out.medium += 1;
    else out.low += 1;
  }
  return out;
}
export function commentedCount(items) {
  return items.filter((item) => typeof item.comment === 'string' && item.comment.trim() !== '').length;
}
