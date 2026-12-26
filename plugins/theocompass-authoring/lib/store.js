import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DENOMINATION_DEFAULT_SCOPE, DENOMINATION_SCOPES, PHASES, taskKeyOf } from './checklist.js';
import { BATCH_ID } from './batch.js';
const DIR_PARTS = ['.theocompass', 'authoring'];
export function reviewsDir(cwd) {
  return join(cwd, ...DIR_PARTS);
}
export function reviewPath(cwd, taskKey) {
  return join(reviewsDir(cwd), `${taskKey.replace(/[^A-Za-z0-9_-]+/g, '_')}.json`);
}
export async function readReview(cwd, taskKey) {
  try {
    const text = await readFile(reviewPath(cwd, taskKey), 'utf8');
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
      throw new Error(`review file for "${taskKey}" is not a valid review (missing items array).`);
    }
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
export async function writeReview(cwd, review) {
  await mkdir(reviewsDir(cwd), { recursive: true });
  const next = { ...review, updatedAt: new Date().toISOString() };
  await writeFile(reviewPath(cwd, review.taskKey), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}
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
export async function bindReviewMode(cwd, taskKey, { mode, blockedQuestions } = {}) {
  if (mode !== 'review' && mode !== 'generate' && mode !== 'mixed') return null;
  const review = await readReview(cwd, taskKey);
  if (review === null) return null;
  const blocked = Array.isArray(blockedQuestions) ? blockedQuestions : [];
  const sameBlocked = JSON.stringify(Array.isArray(review.blocked_questions) ? review.blocked_questions : []) === JSON.stringify(blocked);
  if (review.mode === mode && sameBlocked) return review;
  const next = { ...review, mode, ...(blocked.length > 0 ? { blocked_questions: blocked } : {}) };
  if (blocked.length === 0) delete next.blocked_questions;
  return writeReview(cwd, next);
}
export function briefCachePath(cwd, taskKey) {
  return join(briefsDir(cwd), `${taskKey.replace(/[^A-Za-z0-9_-]+/g, '_')}.json`);
}
export async function deleteBriefCache(cwd, taskKey) {
  await rm(briefCachePath(cwd, taskKey), { force: true });
}
export function briefsDir(cwd) {
  return join(reviewsDir(cwd), 'briefs');
}
export async function readBriefCache(cwd, taskKey) {
  try {
    const parsed = JSON.parse(await readFile(join(briefsDir(cwd), `${taskKey.replace(/[^A-Za-z0-9_-]+/g, '_')}.json`), 'utf8'));
    return parsed !== null && typeof parsed === 'object' && parsed.taskKey === taskKey ? parsed : null;
  } catch {
    return null;
  }
}
export async function writeBriefCache(cwd, taskKey, brief) {
  await mkdir(briefsDir(cwd), { recursive: true });
  const next = { ...brief, taskKey, cachedAt: new Date().toISOString() };
  await writeFile(join(briefsDir(cwd), `${taskKey.replace(/[^A-Za-z0-9_-]+/g, '_')}.json`), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}
export function batchesDir(cwd) {
  return join(reviewsDir(cwd), 'batches');
}
export function batchPath(cwd, batchId) {
  return join(batchesDir(cwd), `${batchId}.json`);
}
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
export async function writeBatch(cwd, batch) {
  await mkdir(batchesDir(cwd), { recursive: true });
  const next = { ...batch, updatedAt: new Date().toISOString() };
  await writeFile(batchPath(cwd, batch.id), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}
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
    }
  }
  return reviews;
}
