/**
 * Pure builder for the review checklist's dsh-ui spec.
 *
 * Exception-based review: only judgment items (review-attention score 7-10)
 * and items carrying a hard deterministic rule error (severity "error") become
 * cards with form controls. Soft rule warnings (e.g. preferred-length hints)
 * and unscored legacy items do not open a card. Every other item is listed in
 * one compact list and, when the reviewer submits with an empty overall note,
 * is recorded as Implement automatically (see autoApproveClean). A non-empty
 * overall note leaves the listed items pending so the note can be handled.
 *
 * @module theocompass-authoring/render
 */
import { phaseInfo, summarize } from './checklist.js';
import { AXIS_OPTIONS } from '../../../shared/rules/scoring.js';
import { BATCH_STATUS_LABELS, MAX_BATCH_ENTITIES, batchEntryStatus } from './batch.js';
import { checkAuthoringItems } from '../../../shared/rules/authoring.js';

/** Sanitize a key into a field id fragment. */
export const san = (key) => String(key).replace(/[^A-Za-z0-9]+/g, '_');

/**
 * Hard deterministic rule ERROR findings for a review's items, keyed by
 * lower-cased target. Only severity "error" findings card an item: soft
 * warnings (preferred length, hints) are reported to the worker on save and do
 * not open a human decision. Findings that cannot be attributed to any item
 * target are collected under '*' (a global exception that cards the checklist).
 * @param {{phase?: string, items?: any[]}} review
 * @returns {Map<string, any[]>}
 */
export function flaggedTargets(review) {
  const items = Array.isArray(review?.items) ? review.items : [];
  const map = new Map();
  let findings = [];
  try {
    findings = checkAuthoringItems(review?.phase, items);
  } catch {
    findings = [];
  }
  const targets = new Set(items.map((item) => String(item?.target ?? '').toLowerCase()));
  for (const f of Array.isArray(findings) ? findings : []) {
    if (f?.severity !== 'error') continue;
    const raw = String(f?.target ?? '').toLowerCase();
    const key = targets.has(raw) ? raw : '*';
    const list = map.get(key);
    if (list) list.push(f);
    else map.set(key, [f]);
  }
  return map;
}

/**
 * Why an item is a card (an exception), or null when it is deterministic-clean
 * and belongs to the auto-handled list.
 * @param {any} item
 * @param {Map<string, any[]>} [flagged] Result of flaggedTargets().
 * @returns {string | null}
 */
export function cardReason(item, flagged) {
  const target = String(item?.target ?? '').toLowerCase();
  const own = flagged && typeof flagged.get === 'function' ? flagged.get(target) ?? [] : [];
  const global = flagged && typeof flagged.get === 'function' ? flagged.get('*') ?? [] : [];
  const findings = own.length > 0 ? own : global;
  if (findings.length > 0) return `flagged by ${findings[0].rule ?? 'rule'}`;
  if (Number.isInteger(item?.score) && item.score >= 7) return `attention ${item.score}/10`;
  return null;
}

/** True when an item needs a review card (judgment 7-10 or a hard rule error). */
export const isCardItem = (item, flagged) => cardReason(item, flagged) !== null;

/** True when an item is listed and handled automatically rather than carded. */
export const isAutoItem = (item, flagged) => cardReason(item, flagged) === null;

/**
 * Auto-approve deterministic-clean listed items after a reviewer submission.
 * Only pending, non-carded items that were not explicitly decided in this
 * submission are touched; carded items and explicitly declined/reset items
 * keep their state. A non-empty overall note pauses auto-approval.
 * @param {string} phase Review phase.
 * @param {any[]} items Review items after applying the submitted decisions.
 * @param {{decidedKeys?: Iterable<string>, note?: string}} [options]
 * @returns {{items: any[], autoApproved: string[]}}
 */
export function autoApproveClean(phase, items, { decidedKeys = [], note = '' } = {}) {
  const list = Array.isArray(items) ? items : [];
  if (typeof note === 'string' && note.trim() !== '') return { items: list, autoApproved: [] };
  const flagged = flaggedTargets({ phase, items: list });
  const decided = new Set(decidedKeys);
  const autoApproved = [];
  const next = list.map((item) => {
    if (item?.decision === 'pending' && !decided.has(item.key) && isAutoItem(item, flagged)) {
      autoApproved.push(item.key);
      return { ...item, decision: 'implement', auto: true };
    }
    return item;
  });
  return { items: next, autoApproved };
}

/** Review-attention band label for a score. */
export const band = (score) => {
  if (!Number.isInteger(score)) return 'unscored';
  if (score >= 7) return 'read closely and decide';
  if (score >= 4) return 'quick check';
  return 'low attention (listed unless a rule error flags it)';
};

/** Answer-scoring lists: [{option_id, answer_text, score}] or [{option_id, score}]. */
export const isScoreList = (value) =>
  Array.isArray(value) &&
  value.every((entry) => entry && typeof entry === 'object' && typeof entry.option_id === 'string' && 'score' in entry);

/** Combined question-hidden axis value: { hidden: weight, scoring: [...] }. */
export const isAxisValue = (value) =>
  Boolean(value) &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  'hidden' in value &&
  isScoreList(value.scoring);

/** Short human label of the dimension behind an axis:/scoring:/hidden: item target. */
export const axisLabel = (item) => {
  const raw = typeof item.target === 'string' ? item.target.split(':')[1] ?? '' : '';
  const option = AXIS_OPTIONS.find((axis) => axis.key.replace(/_avg$/, '').toLowerCase() === raw.toLowerCase());
  return option ? option.label : raw;
};

/** Cell text for a score value; N/A variants render as N/A. */
export const scoreCell = (score) => (score === 'N/A' || score === null || score === undefined || score === '' ? 'N/A' : String(score));

/** Collapse whitespace and truncate for the skim list. */
const short = (text, max = 70) => {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

const suffixOf = (id) => (id.includes('_') ? id.split('_').slice(-1)[0] : id);

/** One-line source list for a card footer. */
const sourcesText = (sources) =>
  (sources ?? [])
    .map((source) => {
      if (typeof source === 'string') return source;
      if (!source) return '';
      if (source.inferred === true) return `${source.title} (inferred)`;
      return source.url ? `${source.title} (${source.url})` : source.title;
    })
    .filter(Boolean)
    .join('; ');

/** Compact summary of an answer-scoring list (shared by skim lines). */
const scoreListSummary = (list, beforeList, isChange) => {
  if (!isChange) return `${list.length} answer scores kept`;
  const before = isScoreList(beforeList) ? beforeList : [];
  const beforeById = new Map(before.map((entry) => [entry.option_id, entry.score]));
  const moved = list.filter((entry) => beforeById.get(entry.option_id) !== entry.score);
  if (moved.length === 0) return `${list.length} answer scores kept`;
  const detail = moved
    .map((entry) => `${suffixOf(entry.option_id)} ${scoreCell(beforeById.get(entry.option_id))}→${scoreCell(entry.score)}`)
    .join(', ');
  return `${moved.length}/${list.length} answer scores changed: ${short(detail, 160)}`;
};

/**
 * Compact one-line summary of a skimmable item for the skim list.
 * @param {any} item Review item.
 * @returns {string}
 */
export function skimSummary(item) {
  const isChange = item.kind === 'change';
  const target = String(item.target ?? '');
  if (isAxisValue(item.value)) {
    const prior = item.before && typeof item.before === 'object' ? item.before : {};
    const hiddenChanged = isChange && scoreCell(prior.hidden) !== scoreCell(item.value.hidden);
    const hiddenText = hiddenChanged
      ? `weight ${scoreCell(prior.hidden)} → ${scoreCell(item.value.hidden)}`
      : `weight kept at ${scoreCell(item.value.hidden)}`;
    return `${hiddenText}; ${scoreListSummary(item.value.scoring, prior.scoring, isChange)}`;
  }
  if (isScoreList(item.value)) {
    const list = item.value;
    return scoreListSummary(list, item.before, isChange);
  }
  if (target.startsWith('hidden:')) {
    return isChange ? `weight ${scoreCell(item.before)} → ${scoreCell(item.value)}` : `weight kept at ${scoreCell(item.value)}`;
  }
  return isChange ? `${short(item.before)} → ${short(item.value)}` : `kept: ${short(item.value)}`;
}

/**
 * One table for an answer-scoring list: option, answer text and current/proposed score.
 * @param {unknown} valueList Proposed scoring list.
 * @param {unknown} beforeList Current scoring list (change items).
 * @param {boolean} isChange
 * @param {Map<string, string>} answerTexts
 */
const scoringTable = (valueList, beforeList, isChange, answerTexts) => {
  const list = isScoreList(valueList) ? valueList : [];
  const before = isChange && isScoreList(beforeList) ? beforeList : [];
  const beforeById = new Map(before.map((entry) => [entry.option_id, entry.score]));
  const rows = list.map((entry) => {
    const text = answerTexts.get(entry.option_id) ?? entry.answer_text ?? entry.option_id;
    const base = [suffixOf(entry.option_id), String(text)];
    return isChange ? [...base, scoreCell(beforeById.get(entry.option_id)), scoreCell(entry.score)] : [...base, scoreCell(entry.score)];
  });
  return isChange
    ? { type: 'table', columns: ['#', 'Answer', 'Current', 'Proposed'], rows }
    : { type: 'table', columns: ['#', 'Answer', 'Score 0-100'], rows };
};

/**
 * Build the dsh-ui checklist spec for one saved review.
 * @param {any} review Review object (see lib/checklist.js normalize).
 * @param {{answerTexts?: Map<string, string>, idPrefix?: string, submit?: boolean}} [options]
 *   `idPrefix` namespaces every field id (used when several entities share one
 *   batch page); `submit: false` omits the per-entity submit button so a batch
 *   page can place one submit after all its entity blocks.
 * @returns {{title: string, gap: number, items: any[]}}
 */
export function buildChecklistSpec(review, { answerTexts = new Map(), idPrefix = '', submit = true } = {}) {
  const info = phaseInfo(review.phase);
  const all = Array.isArray(review.items) ? review.items : [];
  const flagged = flaggedTargets(review);
  const reasons = new Map(all.map((item) => [item, cardReason(item, flagged)]));
  const skim = all.filter((item) => reasons.get(item) === null);
  const carded = all.filter((item) => reasons.get(item) !== null);
  const counts = { change: 0, keep: 0, high: 0, flagged: 0 };
  for (const item of all) {
    if (item.kind === 'keep') counts.keep += 1;
    else counts.change += 1;
    if (Number.isInteger(item.score) && item.score >= 7) counts.high += 1;
    const reason = reasons.get(item);
    if (typeof reason === 'string' && reason.startsWith('flagged by')) counts.flagged += 1;
  }

  const items = [];
  items.push({
    type: 'text',
    size: 'body',
    content:
      `${all.length} pieces of data: ${counts.change} ${counts.change === 1 ? 'CHANGE' : 'CHANGEs'} (proposed changes) and ` +
      `${counts.keep} unchanged (KEEP). ${carded.length} ${carded.length === 1 ? 'item is' : 'items are'} shown as cards for review ` +
      `(${counts.high} judgment ${counts.high === 1 ? 'item' : 'items'} scored 7-10, ${counts.flagged} flagged by a rule error); ` +
      `${skim.length} ${skim.length === 1 ? 'other item is' : 'other items are'} shown only as a plain list (no checklist controls) and taken as Implement when you submit.`,
  });
  items.push({
    type: 'text',
    size: 'muted',
    content:
      'Review score /10: 7-10 read closely and decide (card) · below 7 deterministic-clean (plain list) — unless a deterministic rule error flags the item, which always makes it a card. ' +
      'Soft warnings (e.g. preferred length) and unscored legacy items never open a card. ' +
      'On a card: Implement = accept the proposal (KEEP: keep as is), Not implement = reject it; a comment can stand alone. ' +
      'Listed items are recorded as Implement unless your overall note asks for details or a different decision — the checklist is only for reviewing, ' +
      'and nothing is written to the database until you ask me to apply.',
  });

  if (skim.length > 0) {
    items.push({
      type: 'list',
      items: skim.map((item) => {
        const kind = item.kind === 'keep' ? 'KEEP' : 'CHANGE';
        const score = Number.isInteger(item.score) ? ` [${item.score}/10]` : '';
        return `${kind} · ${item.label ?? item.key}${score} — ${skimSummary(item)}`;
      }),
    });
  }

  for (const item of carded) {
    const kind = item.kind === 'keep' ? 'KEEP' : 'CHANGE';
    const reason = reasons.get(item);
    const why = typeof reason === 'string' && reason.startsWith('flagged by') ? ` · ${reason}` : '';
    const score = Number.isInteger(item.score) ? `${item.score}/10 — ${band(item.score)}${why}` : `unscored${why}`;
    const scoring = String(item.target ?? '').startsWith('scoring:');
    const axis = isAxisValue(item.value);
    const body = [];
    if (axis) {
      body.push({ type: 'text', content: `Dimension: ${axisLabel(item)} (${item.target})`, size: 'caption', tone: 'muted' });
      const hiddenPairs =
        item.kind === 'change'
          ? [{ key: 'Dimension weight', value: `${scoreCell(item.before?.hidden)} → ${scoreCell(item.value.hidden)}` }]
          : [{ key: 'Dimension weight (kept)', value: scoreCell(item.value.hidden) }];
      body.push({ type: 'keyvalue', pairs: hiddenPairs });
      body.push({ type: 'text', content: 'Answer scoring for this axis', size: 'caption', tone: 'muted' });
      body.push(scoringTable(item.value.scoring, item.before?.scoring, item.kind === 'change', answerTexts));
    } else if (scoring) {
      body.push({ type: 'text', content: `Dimension: ${axisLabel(item)} (${item.target})`, size: 'caption', tone: 'muted' });
      body.push(scoringTable(item.value, item.before, item.kind === 'change', answerTexts));
    } else {
      const pairs =
        item.kind === 'change'
          ? [
              { key: 'Current', value: String(item.before ?? '') },
              { key: 'Proposed', value: String(item.value ?? '') },
            ]
          : [{ key: 'Value (kept)', value: String(item.value ?? '') }];
      body.push({ type: 'keyvalue', pairs });
    }
    body.push({ type: 'text', content: `Why: ${item.rationale ?? ''}`, size: 'body' });
    const sources = sourcesText(item.sources);
    if (sources) body.push({ type: 'text', content: `Sources: ${sources}`, size: 'caption', tone: 'muted' });
    if (item.comment) body.push({ type: 'text', content: `Your previous comment: ${item.comment}`, size: 'caption', tone: 'muted' });
    body.push({
      type: 'textarea',
      label: 'Your comment (optional) — e.g. verify this claim, or write the replacement you want',
      placeholder: 'Leave blank if you have no comment',
      rows: 2,
      value: item.comment ?? '',
      id: `${idPrefix}c_${san(item.key)}`,
    });
    body.push({
      type: 'segmented-control',
      options: ['Implement', 'Not implement'],
      label: 'Your decision',
      id: `${idPrefix}d_${san(item.key)}`,
    });
    items.push({ type: 'card', title: `${kind} · ${item.label ?? item.key} · score ${score}`, items: body });
  }

  items.push({
    type: 'textarea',
    label: 'Overall note (optional)',
    placeholder: 'Anything that applies to the whole checklist, or a request for more detail on a skimmed item',
    rows: 2,
    value: review.note ?? '',
    id: `${idPrefix}review_note`,
  });
  if (submit) {
    items.push({
      type: 'submit',
      label: 'Save decisions & comments',
      action: `save_${san(review.taskKey ?? `${review.phase}:${review.id}`)}`,
    });
  }

  return {
    title: `${review.id} · ${info ? info.title : review.phase} — review checklist`,
    gap: 12,
    items,
  };
}

/** Count every typed node in a dsh-ui spec (the validator's 200-node ceiling). */
export function countNodes(value) {
  if (Array.isArray(value)) return value.reduce((sum, entry) => sum + countNodes(entry), 0);
  if (value !== null && typeof value === 'object') {
    let total = typeof value.type === 'string' ? 1 : 0;
    for (const child of Object.values(value)) total += countNodes(child);
    return total;
  }
  return 0;
}

/** Node budget kept below the platform's 200-node ceiling for safety. */
export const BATCH_NODE_BUDGET = 196;

/**
 * Build one merged page spec for a subset of batch entities. Each entity keeps
 * its own full checklist, wrapped in a card and with its field ids prefixed by
 * its batch index (`e<index>_`) so several entities can share a page without
 * colliding; one submit saves the whole page and `tc_authoring_batch_decide`
 * routes fields back to each entity's own review.
 * @param {any} batch Batch.
 * @param {Array<{index: number, review: object}>} pageEntries Entities on this page.
 * @param {{page: number, totalPages: number, answerTexts?: Map<string, string>}} opts
 * @returns {{title: string, gap: number, items: any[]}}
 */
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

/**
 * Plan and build the merged, entity-paginated review pages of a batch.
 * Entities are assigned whole to a page and a page never exceeds the node
 * budget; an entity's checklist is never split across pages. Entities with no
 * pending items (applied, decided, ready to apply) are left out: a page only
 * shows the review work that is still open.
 * @param {any} batch Batch.
 * @param {Record<string, object>} reviewsByKey Review per taskKey.
 * @param {{answerTexts?: Map<string, string>, budget?: number}} [options]
 * @returns {{pages: Array<{page: number, taskKeys: string[], spec: object}>}}
 */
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

/**
 * Build the batch overview spec: one table with one row per entity and its
 * derived status. This is the landing page of the merged batch view.
 * @param {any} batch Batch.
 * @param {object[]} entries Entries from batchEntryStatus with taskKey/id/scope.
 * @returns {{title: string, gap: number, items: any[]}}
 */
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
