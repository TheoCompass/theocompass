import { PHASES, commentedCount, normalizeEntityId, normalizeReviewScope, phaseInfo, scoreBuckets, summarize } from './checklist.js';
import { MAX_AWAITING_REVIEW, batchEntryStatus } from './batch.js';
import { readBatch, readReview } from './store.js';
import { buildBatchPages } from './render.js';
const ITEM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    key: { type: 'string', required: true },
    target: { type: 'string', required: true },
    label: { type: 'string', required: true },
    kind: { type: 'string' },
    score: {},
    before: {},
    value: {},
    rationale: { type: 'string', required: true },
    sources: { type: 'array', required: true, items: { type: 'object' } },
    decision: { type: 'string', required: true },
    appliedAt: {},
    auto: { type: 'boolean' },
    comment: { type: 'string' },
  },
};
export const REVIEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    taskKey: { type: 'string', required: true },
    phase: { type: 'string', required: true },
    entity: { type: 'string', required: true },
    id: { type: 'string', required: true },
    scope: { type: 'string' },
    mode: { type: 'string' },
    blocked_questions: { type: 'array', items: { type: 'string' } },
    title: { type: 'string', required: true },
    ruleSection: { type: 'string', required: true },
    createdAt: { type: 'string', required: true },
    updatedAt: { type: 'string', required: true },
    note: { type: 'string' },
    items: { type: 'array', required: true, items: ITEM_SCHEMA },
  },
};
export const PHASE_NAMES = Object.keys(PHASES);
export const TARGET_GRAMMAR =
  'Targets: question-content -> question:text or option:<OPTION_ID>:answer_text|description|theological_label (generation, question without options: declare options as consecutive option:new1..newN:answer_text|description|theological_label, at least 2 options with all three fields each); ' +
  'question-hidden -> axis:<AxisKey> — ONE item per axis (12 items per question), value {hidden: 0-100 or "N/A", scoring: [{option_id, score}] for every option, 0-100 or "N/A"}; the dimension weight and that axis\'s answer scoring are reviewed, shown and decided together; ' +
  'denomination-data -> denomination:name|family|founded_year|region_origin|description|est_members_global|is_active or ' +
  'answer:<QUESTION_ID>:answer_text|certainty|tolerance|option_ids.';
export const objectOutput = (properties) => ({
  schema: { type: 'object', additionalProperties: false, properties },
  render: (_args, value) => [{ type: 'text', text: value.summary }],
});
export const BATCH_OUTPUT = objectOutput({
  ok: { type: 'boolean', required: true },
  batchId: { type: 'string', required: true },
  batch: { type: 'object', required: true },
  entries: { type: 'array', required: true, items: { type: 'object' } },
  pages: { type: 'array', required: true, items: { type: 'object' } },
  summary: { type: 'string', required: true },
});
export function workspaceOf(exec) {
  const cwd = exec?.agent?.session?.header?.cwd;
  return typeof cwd === 'string' && cwd !== '' ? cwd : process.cwd();
}
export function describeReview(review) {
  const s = summarize(review.items);
  const b = scoreBuckets(review.items);
  return [
    `${review.taskKey} — ${review.title}${typeof review.mode === 'string' ? ` [mode: ${review.mode}]` : ''}`,
    ...(Array.isArray(review.blocked_questions) && review.blocked_questions.length > 0 ? [`blocked (not answerable yet — finish question-content and question-hidden first): ${review.blocked_questions.join(', ')}`] : []),
    `items: ${review.items.length} (change ${s.change}, keep ${s.keep}; implement ${s.implement}, not_implement ${s.not_implement}, pending ${s.pending}, applied ${s.applied}; commented ${commentedCount(review.items)})`,
    `attention (score /10, higher = closer read): high(7-10) ${b.high}, medium(4-6) ${b.medium}, low(0-3) ${b.low}${b.unscored ? `, unscored ${b.unscored}` : ''}`,
    ...(typeof review.note === 'string' && review.note.trim() !== '' ? [`reviewer note: ${review.note}`] : []),
    `rules: ${review.ruleSection}`,
  ].join('\n');
}
export async function requireBatch(cwd, batchId) {
  let batch;
  try {
    batch = await readBatch(cwd, batchId);
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : String(error));
  }
  if (batch === null) {
    throw new Error(`No batch exists with id "${String(batchId)}". Call tc_authoring_batch_begin first.`);
  }
  return batch;
}
export async function viewBatch(cwd, batch) {
  const entries = [];
  const reviewsByKey = {};
  for (let index = 0; index < batch.entities.length; index++) {
    const entity = batch.entities[index];
    const review = await readReview(cwd, entity.taskKey);
    if (review !== null) reviewsByKey[entity.taskKey] = review;
    const status = batchEntryStatus(entity, review);
    entries.push({
      index,
      taskKey: entity.taskKey,
      phase: entity.phase,
      id: entity.id,
      ...(entity.scope === undefined ? {} : { scope: entity.scope }),
      ...(typeof review?.mode === 'string' ? { mode: review.mode } : {}),
      ...(Array.isArray(review?.blocked_questions) && review.blocked_questions.length > 0
        ? { blocked_questions: review.blocked_questions }
        : {}),
      ...status,
      ...(typeof entity.error === 'string' && entity.error !== '' ? { error: entity.error } : {}),
    });
  }
  let pages = [];
  let pageError = null;
  try {
    pages = buildBatchPages(batch, reviewsByKey, { answerTexts: new Map() }).pages.map((p) => ({ page: p.page, taskKeys: p.taskKeys }));
  } catch (error) {
    pageError = error instanceof Error ? error.message : String(error);
  }
  return { entries, pages, ...(pageError === null ? {} : { pageError }) };
}
export function describeBatch(batch, view) {
  const lines = [
    `Batch ${batch.id} — ${batch.phase} — ${batch.entities.length} entit${batch.entities.length === 1 ? 'y' : 'ies'} (max ${MAX_AWAITING_REVIEW} workers / ${MAX_AWAITING_REVIEW} awaiting review).`,
    ...view.entries.map((entry) => `- ${entry.taskKey}: ${entry.status}${entry.mode ? ` [${entry.mode}]` : ''} (${entry.itemCount} items; decided ${entry.implement + entry.not_implement}, pending ${entry.pending}, applied ${entry.applied})${entry.error ? ` — ${entry.error}` : ''}`),
  ];
  if (view.pageError) lines.push(`Page plan problem: ${view.pageError}`);
  else if (view.pages.length > 0) lines.push(`Review pages: ${view.pages.map((p) => `page ${p.page}: ${p.taskKeys.join(', ')}`).join(' | ')}`);
  return lines.join('\n');
}
export function parseDecisionField(value) {
  if (typeof value !== 'string') return { skip: true };
  const normalized = value.trim().toLowerCase();
  if (normalized === '' || normalized === 'pending') return { skip: true };
  if (normalized === 'implement') return { decision: 'implement' };
  if (normalized === 'not implement' || normalized === 'not_implement') return { decision: 'not_implement' };
  return { error: `unknown decision value "${value}" (expected "Implement" or "Not implement").` };
}
export function parseReviewArgs(args) {
  const info = phaseInfo(args.phase);
  if (info === null) throw new Error(`Unknown phase "${args.phase}". Use one of: ${PHASE_NAMES.join(', ')}.`);
  const id = normalizeEntityId(args.id);
  if (id === null) throw new Error('id must be a single question or denomination id such as "GOD_01" or "DENOM_001".');
  const isDenomination = args.phase === 'denomination-data';
  if (!isDenomination && args.scope !== undefined) throw new Error('scope only applies to denomination-data reviews; drop it for question phases.');
  const scoped = isDenomination ? normalizeReviewScope(args.scope) : { ok: true, scope: undefined };
  if (!scoped.ok) throw new Error(scoped.error);
  return { id, scope: isDenomination ? scoped.scope : undefined };
}
