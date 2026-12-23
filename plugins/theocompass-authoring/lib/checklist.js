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
import { SOURCE_STRENGTHS, isValidSourceDescription } from '../../../shared/rules/provenance.js';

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
    title: 'Question hidden-dimension scoring and answer scoring',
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

/**
 * Slices of denomination data that can be reviewed on their own. The mode
 * flags nest (`quick ⊆ standard ⊆ deep`), so "standard minus quick" and
 * "deep minus standard and quick" are the new rows each mode adds.
 */
export const DENOMINATION_SCOPES = Object.freeze({
  all: { title: 'Denomination data — profile and every mode (legacy reviews only)' },
  metadata: { title: 'Denomination data — metadata: the 7 profile fields' },
  quick: { title: 'Denomination data — quick mode: 30 questions (answers and stance)' },
  'standard-extra': { title: 'Denomination data — standard mode: 30 questions beyond quick (answers and stance)' },
  'deep-extra': { title: 'Denomination data — deep mode: 65 questions beyond standard (answers and stance)' },
});

/**
 * Plain-language aliases the user (and an agent's call) may use for a scope.
 * `standard` is the 30 questions the standard mode adds beyond quick, `deep`
 * the 65 it adds beyond standard; each mode is reviewed on its own.
 */
export const DENOMINATION_SCOPE_ALIASES = Object.freeze({
  quick: 'quick',
  standard: 'standard-extra',
  'standard-extra': 'standard-extra',
  deep: 'deep-extra',
  'deep-extra': 'deep-extra',
  all: 'all',
  metadata: 'metadata',
});

/** The scopes a new denomination review may use, one at a time (metadata = the 7 profile fields). */
export const REVIEW_SCOPES = Object.freeze(['metadata', 'quick', 'standard-extra', 'deep-extra']);

/** Human wording of the requirement shown when no scope was named. */
export const SCOPE_REQUIRED_MESSAGE =
  'denomination-data needs an explicit scope: metadata (7 profile fields), quick (30Q), standard (30Q, the questions standard adds beyond quick) or deep (65Q, the questions deep adds beyond standard). Ask the user which slice; never default and never review all 125 questions at once.';

/**
 * Scope used only to read legacy reviews and task keys that predate explicit
 * scopes. New denomination reviews must pass an explicit review scope.
 */
export const DENOMINATION_DEFAULT_SCOPE = 'all';

/** Longest accepted user comment, in characters. */
export const COMMENT_MAX = 2000;

/** Range of the per-piece review-attention score (inclusive). */
export const SCORE_MIN = 0;
export const SCORE_MAX = 10;

/** Longest accepted rationale, in words. Keeps the "Why" short on the card. */
export const RATIONALE_MAX_WORDS = 50;

/**
 * Count words in a rationale: whitespace-separated tokens.
 * @param {string} text
 * @returns {number}
 */
export function rationaleWords(text) {
  return String(text ?? '').trim().split(/\s+/).filter(Boolean).length;
}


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
 * Canonical task key: `<phase>:<id>`, or `<phase>:<scope>:<id>` for
 * denomination data.
 * @param {string} phase Phase name.
 * @param {string} id Entity id.
 * @param {string} [scope] Denomination scope (ignored for other phases).
 * @returns {string}
 */
export function taskKeyOf(phase, id, scope) {
  if (phase === 'denomination-data') {
    return `${phase}:${scope ?? DENOMINATION_DEFAULT_SCOPE}:${id}`;
  }
  return `${phase}:${id}`;
}

/**
 * Validate a denomination scope, defaulting to `all`.
 * @param {unknown} scope Candidate scope.
 * @returns {{ok: true, scope: string} | {ok: false, error: string}}
 */
export function normalizeScope(scope) {
  if (scope === undefined || scope === null || scope === '') {
    return { ok: true, scope: DENOMINATION_DEFAULT_SCOPE };
  }
  const key = typeof scope === 'string' ? scope.trim() : '';
  const canonical = Object.prototype.hasOwnProperty.call(DENOMINATION_SCOPE_ALIASES, key)
    ? DENOMINATION_SCOPE_ALIASES[key]
    : null;
  if (canonical === null) {
    return {
      ok: false,
      error: `unknown denomination scope "${String(scope)}"; use metadata (7 profile fields), quick (30Q), standard (30Q) or deep (65Q) — never all 125 questions at once.`,
    };
  }
  return { ok: true, scope: canonical };
}

/**
 * Validate the scope of a NEW denomination review. Unlike `normalizeScope`
 * (which stays tolerant so legacy `all` reviews and task keys can still be
 * read), this requires the caller to name one mode explicitly.
 * @param {unknown} scope Candidate scope.
 * @returns {{ok: true, scope: string} | {ok: false, error: string}}
 */
export function normalizeReviewScope(scope) {
  if (scope === undefined || scope === null || (typeof scope === 'string' && scope.trim() === '')) {
    return { ok: false, error: SCOPE_REQUIRED_MESSAGE };
  }
  const normalized = normalizeScope(scope);
  if (!normalized.ok) return normalized;
  if (!REVIEW_SCOPES.includes(normalized.scope)) {
    return {
      ok: false,
      error: `scope "${String(scope)}" is not allowed for a new review: reviews are one slice at a time — metadata (7 profile fields), quick (30Q), standard (30Q) or deep (65Q). Never review all 125 questions at once; ask the user which slice to review.`,
    };
  }
  return normalized;
}

/**
 * Parse a task key back into phase and id.
 * @param {unknown} taskKey Candidate key.
 * @returns {{ok: true, phase: string, id: string, entity: string, scope?: string} | {ok: false, error: string}}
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
  const rest = taskKey.slice(at + 1);
  const info = phaseInfo(phase);
  if (info === null) {
    return {
      ok: false,
      error: `unknown phase "${phase}"; use one of: ${Object.keys(PHASES).join(', ')}.`,
    };
  }
  if (info.entity === 'denomination') {
    const parts = rest.split(':');
    let scope = DENOMINATION_DEFAULT_SCOPE;
    let rawId = rest;
    if (parts.length === 2) {
      [scope, rawId] = parts;
    } else if (parts.length > 2) {
      return { ok: false, error: `taskKey "${taskKey}" must look like "denomination-data:<scope>:<id>".` };
    }
    const scoped = normalizeScope(scope);
    if (!scoped.ok) return scoped;
    const id = normalizeEntityId(rawId);
    if (id === null) return { ok: false, error: `invalid entity id in taskKey "${taskKey}".` };
    return { ok: true, phase, id, entity: info.entity, scope: scoped.scope };
  }
  const id = normalizeEntityId(rest);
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
  // An item whose value equals the current value is a "keep" item, even when
  // the caller did not say so explicitly.
  if (kind === null) kind = isDeepStrictEqual(before, record.value) ? 'keep' : 'change';
  if (kind === 'keep' && !isDeepStrictEqual(before, record.value)) {
    return {
      ok: false,
      error: `${where} (${key}) is a "keep" item, so value must equal before (the current value).`,
    };
  }
  // `score` tells the reviewer what can be skimmed and what deserves a
  // closer read: an integer 0-10, higher meaning "look at this harder".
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

/**
 * Normalize a sources list: strings become `{title}`; objects keep a short
 * title and an optional http(s) URL. `{title, inferred: true}` marks an
 * inferred basis: the title states the basis and a URL is not allowed. An
 * optional `description` (15–25 words) explains what the source says about
 * this answer, or why the stance is inferred; it is kept only when supplied.
 * @param {unknown} raw Candidate sources.
 * @returns {Array<{title: string, url?: string, inferred?: true}> | null} Normalized list, or null when invalid.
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
    // Written sources always carry a strength: an explicit one, or the
    // conservative default of a credible secondary source (cap Pretty Sure).
    written.strength = typeof strength === 'string' ? strength : 'secondary';
    if (cleanDescription) written.description = cleanDescription;
    out.push(written);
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
 * Normalize one reviewer value: a bare decision string, or an object
 * `{decision?, comment?}` where the comment is the reviewer's free-text note
 * for that item.
 * @param {unknown} raw Reviewer value.
 * @returns {{ok: true, decision?: string, comment?: string} | {ok: false, error: string}}
 */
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

/**
 * Apply reviewer changes to an item list. A value may be a decision string or
 * an object `{decision?, comment?}`; a comment alone never changes the
 * decision, and writing a comment on an approved-and-applied item keeps the
 * apply receipt intact.
 * @param {object[]} items Current items.
 * @param {Record<string, unknown>} decisions Map of item key -> decision or reviewer value.
 * @returns {{ok: true, items: object[]} | {ok: false, errors: string[]}}
 */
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
      // Flipping a decision invalidates an earlier apply receipt for that item.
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

/**
 * Count items per review-attention band: low (0-3, safe to skim), medium
 * (4-6, quick check), high (7-10, read closely). Items saved before scores
 * existed are counted as `unscored` instead of being guessed.
 * @param {object[]} items Items.
 * @returns {{low: number, medium: number, high: number, unscored: number}}
 */
export function scoreBuckets(items) {
  const out = { low: 0, medium: 0, high: 0, unscored: 0 };
  for (const item of items) {
    if (!Number.isInteger(item.score)) out.unscored += 1;
    else if (item.score >= 7) out.high += 1;
    else if (item.score >= 4) out.medium += 1;
    else out.low += 1;
  }
  return out;
}

/**
 * Number of items carrying a reviewer comment.
 * @param {object[]} items Items.
 * @returns {number}
 */
export function commentedCount(items) {
  return items.filter((item) => typeof item.comment === 'string' && item.comment.trim() !== '').length;
}
