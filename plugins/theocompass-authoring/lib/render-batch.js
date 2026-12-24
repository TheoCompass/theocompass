import { phaseInfo, summarize } from './checklist.js';
import { BATCH_STATUS_LABELS, MAX_BATCH_ENTITIES, batchEntryStatus } from './batch.js';
import { buildChecklistSpec, san } from './render-checklist.js';
export function countNodes(value) {
  if (Array.isArray(value)) return value.reduce((sum, entry) => sum + countNodes(entry), 0);
  if (value !== null && typeof value === 'object') {
    let total = typeof value.type === 'string' ? 1 : 0;
    for (const child of Object.values(value)) total += countNodes(child);
    return total;
  }
  return 0;
}
export const BATCH_NODE_BUDGET = 196;
function buildBatchPageSpec(batch, pageEntries, { page, totalPages, answerTexts = new Map() }) {
  const info = phaseInfo(batch.phase);
  const names = pageEntries.map(({ review }) => review.id).join(', ');
  const items = [
    {
      type: 'text',
      size: 'body',
      content:
        `Batch ${batch.id} · ${info ? info.title : batch.phase} · page ${page} of ${totalPages}: ${names}. ` +
        'Each entity below is one complete checklist; its controls are prefixed internally per entity, and one submit saves every entity on this page.',
    },
  ];
  for (const { index, review } of pageEntries) {
    const spec = buildChecklistSpec(review, { answerTexts, idPrefix: `e${index}_`, submit: false });
    const s = summarize(review.items);
    items.push({
      type: 'card',
      title: `${review.id} · ${info ? info.title : batch.phase} · ${review.items.length} items (${s.change} change, ${s.keep} keep)`,
      items: spec.items,
    });
  }
  items.push({
    type: 'submit',
    label: pageEntries.length === 1 ? 'Save decisions & comments' : 'Save decisions for this page',
    action: `save_batch_${san(batch.id)}`,
  });
  return {
    title: `Batch ${batch.id} · ${batch.phase} — page ${page}/${totalPages}`,
    gap: 12,
    items,
  };
}
export function buildBatchPages(batch, reviewsByKey, { answerTexts = new Map(), budget = BATCH_NODE_BUDGET } = {}) {
  const entries = batch.entities
    .map((entity, index) => ({ index, taskKey: entity.taskKey, entity, review: reviewsByKey[entity.taskKey] }))
    .filter((entry) => entry.review !== undefined && Array.isArray(entry.review.items) && entry.review.items.length > 0)
    .filter((entry) => batchEntryStatus(entry.entity, entry.review).pending > 0);
  const groups = [];
  let current = [];
  const measure = (subset) =>
    countNodes(buildBatchPageSpec(batch, subset, { page: 1, totalPages: 1, answerTexts }));
  for (const entry of entries) {
    const candidate = [...current, entry];
    const size = measure(candidate);
    if (size <= budget) {
      current = candidate;
      continue;
    }
    if (current.length === 0) {
      throw new Error(`checklist for ${entry.review.id} alone is ${size} nodes, over the ${budget}-node page budget; split its items before batching.`);
    }
    groups.push(current);
    current = [entry];
    const single = measure(current);
    if (single > budget) {
      throw new Error(`checklist for ${entry.review.id} alone is ${single} nodes, over the ${budget}-node page budget; split its items before batching.`);
    }
  }
  if (current.length > 0) groups.push(current);
  const totalPages = groups.length;
  return {
    pages: groups.map((subset, i) => ({
      page: i + 1,
      taskKeys: subset.map((entry) => entry.taskKey),
      spec: buildBatchPageSpec(batch, subset, { page: i + 1, totalPages, answerTexts }),
    })),
  };
}
export function buildBatchOverviewSpec(batch, entries) {
  const info = phaseInfo(batch.phase);
  const rows = entries.map((entry) => [
    entry.taskKey,
    entry.status,
    String(entry.itemCount ?? 0),
    `${(entry.implement ?? 0) + (entry.not_implement ?? 0)}/${entry.itemCount ?? 0}`,
    String(entry.applied ?? 0),
  ]);
  const awaiting = entries.filter((entry) => entry.status === 'needs_review' || entry.status === 'partially_decided').length;
  return {
    title: `Batch ${batch.id} · ${info ? info.title : batch.phase}`,
    gap: 12,
    items: [
      {
        type: 'text',
        size: 'body',
        content:
          `Parallel authoring batch ${batch.id} — ${info ? info.title : batch.phase}. ` +
          `${entries.length} entit${entries.length === 1 ? 'y' : 'ies'} of the same stage; ` +
          `${entries.length} worker slot${entries.length === 1 ? '' : 's'} max ${MAX_BATCH_ENTITIES}; ${awaiting} awaiting your review. ` +
          'Open the per-entity pages to review; apply always runs serially, one entity at a time.',
      },
      {
        type: 'table',
        columns: ['Entity', 'Status', 'Items', 'Decided', 'Applied'],
        rows,
      },
      {
        type: 'text',
        size: 'muted',
        content: Object.entries(BATCH_STATUS_LABELS)
          .map(([status, label]) => `${status}: ${label}`)
          .join(' · '),
      },
    ],
  };
}
