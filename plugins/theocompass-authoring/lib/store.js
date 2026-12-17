/**
 * Local, git-ignored checklist store for the authoring workflow.
 *
 * Each review lives in `<workspace>/.theocompass/authoring/<task>.json`.
 * The store is deliberately plain JSON on disk so the user can inspect or
 * delete a review by hand, and so the state survives across chat turns.
 *
 * @module theocompass-authoring/store
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DENOMINATION_DEFAULT_SCOPE, DENOMINATION_SCOPES, PHASES, taskKeyOf } from './checklist.js';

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
