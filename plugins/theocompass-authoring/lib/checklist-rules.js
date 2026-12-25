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
export const DECISIONS = Object.freeze(['pending', 'implement', 'not_implement']);
export const KINDS = Object.freeze(['change', 'keep']);
export const DENOMINATION_SCOPES = Object.freeze({
  all: { title: 'Denomination data — profile and every mode (legacy reviews only)' },
  metadata: { title: 'Denomination data — metadata: the 7 profile fields' },
  quick: { title: 'Denomination data — quick mode: 30 questions (answers and stance)' },
  'standard-extra': { title: 'Denomination data — standard mode: 30 questions beyond quick (answers and stance)' },
  'deep-extra': { title: 'Denomination data — deep mode: 65 questions beyond standard (answers and stance)' },
});
export const DENOMINATION_SCOPE_ALIASES = Object.freeze({
  quick: 'quick',
  standard: 'standard-extra',
  'standard-extra': 'standard-extra',
  deep: 'deep-extra',
  'deep-extra': 'deep-extra',
  all: 'all',
  metadata: 'metadata',
});
export const REVIEW_SCOPES = Object.freeze(['metadata', 'quick', 'standard-extra', 'deep-extra']);
export const SCOPE_REQUIRED_MESSAGE =
  'denomination-data needs an explicit scope: metadata (7 profile fields), quick (30Q), standard (30Q, the questions standard adds beyond quick) or deep (65Q, the questions deep adds beyond standard). Ask the user which slice; never default and never review all 125 questions at once.';
export const DENOMINATION_DEFAULT_SCOPE = 'all';
export const COMMENT_MAX = 2000;
export const SCORE_MIN = 0;
export const SCORE_MAX = 10;
export const SCORE_CARD_MIN = 7;
export const RATIONALE_MAX_WORDS = 50;
export function rationaleWords(text) {
  return String(text ?? '').trim().split(/\s+/).filter(Boolean).length;
}
const ENTITY_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
export function phaseInfo(phase) {
  if (typeof phase !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(PHASES, phase) ? PHASES[phase] : null;
}
export function normalizeEntityId(id) {
  if (typeof id !== 'string') return null;
  const trimmed = id.trim();
  return ENTITY_ID.test(trimmed) ? trimmed : null;
}
export function taskKeyOf(phase, id, scope) {
  if (phase === 'denomination-data') {
    return `${phase}:${scope ?? DENOMINATION_DEFAULT_SCOPE}:${id}`;
  }
  return `${phase}:${id}`;
}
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
