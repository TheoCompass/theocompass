/**
 * Pure helpers for parallel authoring batches.
 *
 * A batch groups up to twelve entities of the SAME stage so independent workers
 * can prepare their checklists concurrently. The batch is only a grouping for
 * review, status and pagination: every entity still has its own review file,
 * its own decisions and its own apply call (applied serially, one at a time).
 *
 * @module theocompass-authoring/batch
 */

import {
  DENOMINATION_DEFAULT_SCOPE,
  DENOMINATION_SCOPES,
  PHASES,
  approvedUnapplied,
  normalizeEntityId,
  normalizeScope,
  summarize,
  taskKeyOf,
} from './checklist.js';

/** Hard cap on entities (and therefore workers) in one batch. */
export const MAX_BATCH_ENTITIES = 12;

/** Hard cap on reviews awaiting the reviewer's decision at any one time. */
export const MAX_AWAITING_REVIEW = 12;

/** Denomination scopes that write to a row slice; disjoint slices may share a batch. */
const SCOPE_ROWS = Object.freeze({
  all: ['metadata', 'quick', 'standard-extra', 'deep-extra'],
  metadata: ['metadata'],
  quick: ['quick'],
  'standard-extra': ['standard-extra'],
  'deep-extra': ['deep-extra'],
});

/** Batch id grammar. */
export const BATCH_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

/**
 * Validate the entities of a new batch.
 * @param {unknown} phase Stage name.
 * @param {unknown} rawEntities Array of entity ids (strings) or `{ id, scope? }`.
 * @returns {{ok: true, phase: string, entities: object[]} | {ok: false, errors: string[]}}
 */
export function normalizeBatchEntities(phase, rawEntities) {
  if (typeof phase !== 'string' || !Object.prototype.hasOwnProperty.call(PHASES, phase)) {
    return { ok: false, errors: [`unknown phase "${String(phase)}"; use one of: ${Object.keys(PHASES).join(', ')}.`] };
  }
  if (!Array.isArray(rawEntities) || rawEntities.length === 0) {
    return { ok: false, errors: ['entities must be a non-empty array of entity ids or { id, scope } objects.'] };
  }
  if (rawEntities.length > MAX_BATCH_ENTITIES) {
    return { ok: false, errors: [`a batch holds at most ${MAX_BATCH_ENTITIES} entities (one worker per entity); start another batch for the rest.`] };
  }
  const errors = [];
  const entities = [];
  const seen = new Set();
  const isDenomination = phase === 'denomination-data';
  rawEntities.forEach((raw, index) => {
    let rawId;
    let rawScope;
    if (typeof raw === 'string') {
      rawId = raw;
    } else if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
      rawId = raw.id;
      rawScope = raw.scope;
    } else {
      errors.push(`entities[${index}]: expected an entity id string or { id, scope? }.`);
      return;
    }
    const id = normalizeEntityId(rawId);
    if (id === null) {
      errors.push(`entities[${index}]: invalid entity id "${String(rawId)}" (e.g. "GOD_01" or "DENOM_001").`);
      return;
    }
    if (!isDenomination && rawScope !== undefined && rawScope !== null && rawScope !== '') {
      errors.push(`entities[${index}]: scope only applies to denomination-data batches; drop it for ${phase}.`);
      return;
    }
    let scope;
    if (isDenomination) {
      const scoped = normalizeScope(rawScope);
      if (!scoped.ok) {
        errors.push(`entities[${index}]: ${scoped.error}`);
        return;
      }
      scope = scoped.scope;
    }
    const taskKey = taskKeyOf(phase, id, scope);
    if (seen.has(taskKey)) {
      errors.push(`duplicate entity ${taskKey} in one batch.`);
      return;
    }
    seen.add(taskKey);
    entities.push({ taskKey, phase, id, ...(scope === undefined ? {} : { scope }) });
  });
  // Two slices of the same denomination may not overlap in one batch.
  if (isDenomination) {
    for (let i = 0; i < entities.length; i++) {
      for (let j = i + 1; j < entities.length; j++) {
        const a = entities[i];
        const b = entities[j];
        if (a.id !== b.id) continue;
        const overlap = SCOPE_ROWS[a.scope].filter((row) => SCOPE_ROWS[b.scope].includes(row));
        if (overlap.length > 0) {
          errors.push(`denomination ${a.id}: scopes "${a.scope}" and "${b.scope}" overlap (${overlap.join(', ')}) — use disjoint slices in one batch.`);
        }
      }
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, phase, entities };
}

/**
 * Derive the review status of one batch entity.
 * Successful completion is always derived from the review's decisions, so the
 * status cannot drift from the stored checklist; workers only report queued /
 * running / failed explicitly.
 * @param {object} entity Batch entity `{ taskKey, state?, error? }`.
 * @param {object | null} review Review file, or null.
 * @returns {{status: string, itemCount: number, change: number, keep: number, pending: number, implement: number, not_implement: number, applied: number, awaiting: boolean}}
 */
export function batchEntryStatus(entity, review) {
  const items = Array.isArray(review?.items) ? review.items : [];
  const s = summarize(items);
  const counts = {
    itemCount: items.length,
    change: s.change,
    keep: s.keep,
    pending: s.pending,
    implement: s.implement,
    not_implement: s.not_implement,
    applied: s.applied,
  };
  let status;
  if (entity.state === 'failed') {
    status = 'failed';
  } else if (items.length > 0) {
    if (s.pending > 0) {
      status = s.implement + s.not_implement > 0 ? 'partially_decided' : 'needs_review';
    } else if (approvedUnapplied(items).length > 0) {
      status = 'ready_to_apply';
    } else if (s.applied > 0) {
      status = 'applied';
    } else {
      status = 'decided';
    }
  } else {
    status = entity.state === 'running' ? 'running' : 'queued';
  }
  return { status, ...counts, awaiting: s.pending > 0 };
}

/** Human explanation of each derived status. */
export const BATCH_STATUS_LABELS = Object.freeze({
  queued: 'queued — checklist not generated yet',
  running: 'running — worker is generating the checklist',
  needs_review: 'needs review — checklist ready, no decision yet',
  partially_decided: 'partially decided — some items still pending',
  ready_to_apply: 'ready to apply — all decided, approved items not yet written',
  applied: 'applied — approved items written',
  decided: 'decided — all items rejected / kept, nothing to write',
  failed: 'failed — worker gave up; reported for a fresh retry',
});

/** All denomination scopes (re-exported for batch descriptions). */
export { DENOMINATION_DEFAULT_SCOPE, DENOMINATION_SCOPES };
