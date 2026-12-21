/**
 * Local, git-ignored checklist store for the authoring workflow.
 *
 * Each review lives in `<workspace>/.theocompass/authoring/<task>.json`.
 * The store is deliberately plain JSON on disk so the user can inspect or
 * delete a review by hand, and so the state survives across chat turns.
 *
 * @module theocompass-authoring/store
 */

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DENOMINATION_DEFAULT_SCOPE, DENOMINATION_SCOPES, PHASES, taskKeyOf } from './checklist.js';
import { BATCH_ID } from './batch.js';

const DIR_PARTS = ['.theocompass', 'authoring'];

/**
 * Directory holding the review files for a workspace.
 * @param {string} cwd Workspace root.
 * @returns {string}
 */
export function reviewsDir(cwd) {
  return join(cwd, ...DIR_PARTS);
}

/**
 * File path for one review.
 * @param {string} cwd Workspace root.
 * @param {string} taskKey Canonical task key.
 * @returns {string}
 */
export function reviewPath(cwd, taskKey) {
  return join(reviewsDir(cwd), `${taskKey.replace(/[^A-Za-z0-9_-]+/g, '_')}.json`);
}

/**
 * Read a review, or null when it does not exist yet.
 * @param {string} cwd Workspace root.
 * @param {string} taskKey Canonical task key.
 * @returns {Promise<object | null>}
 */
export async function readReview(cwd, taskKey) {
  try {
    const text = await readFile(reviewPath(cwd, taskKey), 'utf8');
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
      throw new Error(`review file for "${taskKey}" is not a valid review (missing items array).`);
    }
    // Tolerate review files written before comments / scopes existed.
    parsed.items = parsed.items.map((item) => ({
      comment: '',
      decision: 'pending',
      appliedAt: null,
      score: null,
      ...item,
    }));
    if (typeof parsed.note !== 'string') parsed.note = '';
    return parsed;
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * Persist a review.
 * @param {string} cwd Workspace root.
 * @param {object} review Review object.
 * @returns {Promise<object>} The persisted review, with updatedAt refreshed.
 */
export async function writeReview(cwd, review) {
  await mkdir(reviewsDir(cwd), { recursive: true });
  const next = { ...review, updatedAt: new Date().toISOString() };
  await writeFile(reviewPath(cwd, review.taskKey), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}

/**
 * Create the review for a task when absent; otherwise return the existing one.
 * An existing review is never reset here so a resumed task keeps its decisions.
 * @param {string} cwd Workspace root.
 * @param {string} phase Phase name.
 * @param {string} id Entity id.
 * @param {string} [scope] Denomination scope (only meaningful for denomination data).
 * @returns {Promise<{review: object, created: boolean}>}
 */
export async function beginReview(cwd, phase, id, scope) {
  const scoped = phase === 'denomination-data';
  const scopeValue = scoped ? scope ?? DENOMINATION_DEFAULT_SCOPE : null;
  const taskKey = taskKeyOf(phase, id, scopeValue);
  const existing = await readReview(cwd, taskKey);
  if (existing !== null) return { review: existing, created: false };
  const now = new Date().toISOString();
  const info = PHASES[phase];
  const review = {
    taskKey,
    phase,
    entity: info.entity,
    id,
    ...(scoped ? { scope: scopeValue } : {}),
    title: scoped ? DENOMINATION_SCOPES[scopeValue].title : info.title,
    ruleSection: info.ruleSection,
    createdAt: now,
    updatedAt: now,
    ...(scoped ? { note: '' } : {}),
    items: [],
  };
  return { review: await writeReview(cwd, review), created: true };
}

/**
 * Directory holding cached authoring briefs (one per task). Kept in its own
 * subdirectory so review scans never mistake a brief for a review.
 * @param {string} cwd Workspace root.
 * @returns {string}
 */
export function briefsDir(cwd) {
  return join(reviewsDir(cwd), 'briefs');
}

/**
 * Read a cached brief, or null when absent/unreadable.
 * @param {string} cwd Workspace root.
 * @param {string} taskKey Canonical task key.
 * @returns {Promise<object | null>}
 */
export async function readBriefCache(cwd, taskKey) {
  try {
    const parsed = JSON.parse(await readFile(join(briefsDir(cwd), `${taskKey.replace(/[^A-Za-z0-9_-]+/g, '_')}.json`), 'utf8'));
    return parsed !== null && typeof parsed === 'object' && parsed.taskKey === taskKey ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Persist a cached brief.
 * @param {string} cwd Workspace root.
 * @param {string} taskKey Canonical task key.
 * @param {object} brief Brief object.
 * @returns {Promise<object>}
 */
export async function writeBriefCache(cwd, taskKey, brief) {
  await mkdir(briefsDir(cwd), { recursive: true });
  const next = { ...brief, taskKey, cachedAt: new Date().toISOString() };
  await writeFile(join(briefsDir(cwd), `${taskKey.replace(/[^A-Za-z0-9_-]+/g, '_')}.json`), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}

/**
 * Directory holding batch files. Kept inside the authoring state directory but
 * in its own subdirectory so review scans never mistake a batch for a review.
 * @param {string} cwd Workspace root.
 * @returns {string}
 */
export function batchesDir(cwd) {
  return join(reviewsDir(cwd), 'batches');
}

/**
 * File path for one batch.
 * @param {string} cwd Workspace root.
 * @param {string} batchId Batch id.
 * @returns {string}
 */
export function batchPath(cwd, batchId) {
  return join(batchesDir(cwd), `${batchId}.json`);
}

/**
 * Read a batch, or null when it does not exist yet.
 * @param {string} cwd Workspace root.
 * @param {string} batchId Batch id.
 * @returns {Promise<object | null>}
 */
export async function readBatch(cwd, batchId) {
  if (typeof batchId !== 'string' || !BATCH_ID.test(batchId)) {
    throw new Error(`invalid batch id "${String(batchId)}".`);
  }
  try {
    const parsed = JSON.parse(await readFile(batchPath(cwd, batchId), 'utf8'));
    if (parsed === null || typeof parsed !== 'object' || !Array.isArray(parsed.entities)) {
      throw new Error(`batch file "${batchId}" is not a valid batch (missing entities array).`);
    }
    return parsed;
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * Persist a batch.
 * @param {string} cwd Workspace root.
 * @param {object} batch Batch object.
 * @returns {Promise<object>} The persisted batch, with updatedAt refreshed.
 */
export async function writeBatch(cwd, batch) {
  await mkdir(batchesDir(cwd), { recursive: true });
  const next = { ...batch, updatedAt: new Date().toISOString() };
  await writeFile(batchPath(cwd, batch.id), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}

/**
 * Read every review in the workspace (batch files live in a subdirectory and
 * are skipped). Files that are not parseable are ignored rather than crashing
 * a status scan.
 * @param {string} cwd Workspace root.
 * @returns {Promise<object[]>}
 */
export async function listReviews(cwd) {
  let names;
  try {
    names = await readdir(reviewsDir(cwd));
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return [];
    throw error;
  }
  const reviews = [];
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    try {
      const parsed = JSON.parse(await readFile(join(reviewsDir(cwd), name), 'utf8'));
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.items) && typeof parsed.taskKey === 'string') {
        reviews.push(parsed);
      }
    } catch {
      // A half-written or hand-edited file should not break the queue scan.
    }
  }
  return reviews;
}
