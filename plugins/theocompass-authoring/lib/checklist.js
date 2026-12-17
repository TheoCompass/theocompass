/**
 * Authoring checklist model for the TheoCompass one-entity, one-stage workflow.
 *
 * A review is scoped to exactly one phase (question content, question hidden
 * dimensions, or denomination data) and exactly one entity id. Every proposed
 * piece of data in scope is a checklist item — including pieces that need no
 * change ("keep" items) — carrying `before`, `value`, `rationale`, `sources`,
 * and a `decision` the user can flip to `implement` or `not_implement`. There
 * is no cap on the number of items: a checklist must cover the whole task, so
 * nothing is silently omitted.
 *
 * Pure data helpers only: no I/O lives here.
 *
 * @module theocompass-authoring/checklist
 */

import { isDeepStrictEqual } from 'node:util';

/** The three ordered authoring stages, in the order the user prompts them. */
export const PHASES = Object.freeze({
  'question-content': {
    entity: 'question',
    order: 1,
    title: 'Question content — wording, answers, descriptions and labels',
    ruleSection: 'docs/DATA_AUTHORING_RULES.md §1 Question content rules',
  },
  'question-hidden': {
    entity: 'question',
    order: 2,
    title: 'Question hidden-dimension scoring',
    ruleSection: 'docs/DATA_AUTHORING_RULES.md §2 Hidden dimensions and scoring',
  },
  'denomination-data': {
    entity: 'denomination',
    order: 3,
    title: 'Denomination data',
    ruleSection: 'docs/DATA_AUTHORING_RULES.md §3 Denomination rules',
  },
});

/** Allowed decision values. */
export const DECISIONS = Object.freeze(['pending', 'implement', 'not_implement']);

/**
 * Item kinds. `change` proposes a new value; `keep` states that the current
 * value already passes review and should stay as it is. Both kinds are listed
 * so the reviewer can see that every piece of data was looked at.
 */
export const KINDS = Object.freeze(['change', 'keep']);


const ENTITY_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

/**
 * Validate a phase name.
 * @param {unknown} phase Candidate phase.
 * @returns {null | {entity: string, order: number, title: string, ruleSection: string}}
 */
export function phaseInfo(phase) {
  if (typeof phase !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(PHASES, phase) ? PHASES[phase] : null;
}

/**
 * Validate an entity id for a phase.
 * @param {unknown} id Candidate id, e.g. `GOD_01` or `DENOM_001`.
 * @returns {string | null} Trimmed id, or null when invalid.
 */
export function normalizeEntityId(id) {
  if (typeof id !== 'string') return null;
  const trimmed = id.trim();
  return ENTITY_ID.test(trimmed) ? trimmed : null;
}

/**
 * Canonical task key: `<phase>:<id>`.
 * @param {string} phase Phase name.
 * @param {string} id Entity id.
 * @returns {string}
 */
export function taskKeyOf(phase, id) {
  return `${phase}:${id}`;
}

/**
 * Parse a task key back into phase and id.
 * @param {unknown} taskKey Candidate key.
 * @returns {{ok: true, phase: string, id: string, entity: string} | {ok: false, error: string}}
 */
export function parseTaskKey(taskKey) {
  if (typeof taskKey !== 'string') {
    return { ok: false, error: 'taskKey must be a string like "question-content:GOD_01".' };
  }
  const at = taskKey.indexOf(':');
  if (at <= 0) {
    return { ok: false, error: `taskKey "${taskKey}" must look like "<phase>:<id>".` };
  }
  const phase = taskKey.slice(0, at);
  const id = normalizeEntityId(taskKey.slice(at + 1));
  const info = phaseInfo(phase);
  if (info === null) {
    return {
      ok: false,
      error: `unknown phase "${phase}"; use one of: ${Object.keys(PHASES).join(', ')}.`,
    };
  }
  if (id === null) {
    return { ok: false, error: `invalid entity id in taskKey "${taskKey}".` };
  }
  return { ok: true, phase, id, entity: info.entity };
}

/**
 * Validate and normalize one checklist item.
 * @param {unknown} raw Candidate item from the model.
 * @param {number} index Position in the submitted list (for error messages).
 * @returns {{ok: true, item: object} | {ok: false, error: string}}
 */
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
  // An item whose value equals the current value is a "keep" item, even when
  // the caller did not say so explicitly.
  if (kind === null) kind = isDeepStrictEqual(before, record.value) ? 'keep' : 'change';
  if (kind === 'keep' && !isDeepStrictEqual(before, record.value)) {
    return {
      ok: false,
      error: `${where} (${key}) is a "keep" item, so value must equal before (the current value).`,
    };
  }
  const sources = normalizeSources(record.sources);
  if (sources === null) {
    return {
      ok: false,
      error: `${where} (${key}).sources must be an array of strings or {title, url} objects.`,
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
      before,
      value: record.value,
      rationale,
      sources,
      decision: 'pending',
      appliedAt: null,
    },
  };
}

/**
 * Normalize a sources list: strings become `{title}`; objects keep a short
 * title and an optional http(s) URL.
 * @param {unknown} raw Candidate sources.
 * @returns {Array<{title: string, url?: string}> | null} Normalized list, or null when invalid.
 */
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
    const { title, url } = /** @type {Record<string, unknown>} */ (entry);
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const cleanUrl = typeof url === 'string' ? url.trim() : '';
    if (cleanTitle === '' && cleanUrl === '') return null;
    if (cleanUrl !== '' && !/^https?:\/\//i.test(cleanUrl)) return null;
    out.push(cleanUrl === '' ? { title: cleanTitle } : { title: cleanTitle || cleanUrl, url: cleanUrl });
  }
  return out;
}

/**
 * Normalize a submitted item list for one task.
 * @param {unknown} rawItems Candidate items.
 * @returns {{ok: true, items: object[]} | {ok: false, errors: string[]}}
 */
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

/**
 * Apply user decisions to an item list.
 * @param {object[]} items Current items.
 * @param {Record<string, unknown>} decisions Map of item key -> decision.
 * @returns {{ok: true, items: object[]} | {ok: false, errors: string[]}}
 */
export function applyDecisions(items, decisions) {
  if (decisions === null || typeof decisions !== 'object' || Array.isArray(decisions)) {
    return { ok: false, errors: ['decisions must be an object mapping item keys to "implement" or "not_implement".'] };
  }
  const errors = [];
  const byKey = new Map(items.map((item) => [item.key, item]));
  for (const [key, raw] of Object.entries(decisions)) {
    if (!byKey.has(key)) {
      errors.push(`unknown item key "${key}".`);
      continue;
    }
    const decision = typeof raw === 'string' ? raw.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
    if (decision !== 'implement' && decision !== 'not_implement' && decision !== 'pending') {
      errors.push(`decision for "${key}" must be "implement", "not_implement" or "pending".`);
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  const next = items.map((item) => {
    if (!Object.prototype.hasOwnProperty.call(decisions, item.key)) return item;
    const decision = String(decisions[item.key]).trim().toLowerCase().replace(/[\s-]+/g, '_');
    // Flipping a decision invalidates an earlier apply receipt for that item.
    return { ...item, decision, appliedAt: decision === 'implement' ? item.appliedAt ?? null : null };
  });
  return { ok: true, items: next };
}

/**
 * Count items per decision state.
 * @param {object[]} items Items.
 * @returns {{pending: number, implement: number, not_implement: number, applied: number, keep: number, change: number}}
 */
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

/**
 * Items the user approved but that have not been written yet.
 * @param {object[]} items Items.
 * @returns {object[]}
 */
export function approvedUnapplied(items) {
  return items.filter((item) => item.decision === 'implement' && !item.appliedAt);
}
