/**
 * theocompass-authoring — DeepSeek Harness tool plugin.
 *
 * One-entity, one-stage authoring reviews for TheoCompass. Each review is a
 * persistent, complete checklist of every piece of data in scope: "change"
 * items propose a value (before → value, rationale, sources) and "keep" items
 * state that the current value already passes, so nothing is silently omitted.
 * The user flips every item to "implement" or "not implement" in the chat
 * checklist. Only "change" items marked "implement" are written, through the
 * same admin API the admin pages call, by `tc_authoring_apply`; "implement"
 * on a "keep" item just records that the current value stays as it is.
 *
 * The three stages, always worked in this order and one entity at a time:
 *   question-content  (wording, answers, descriptions, labels of one question)
 *   question-hidden   (hidden-dimension weights AND the per-option answer scoring of one question)
 *   denomination-data (one denomination: profile, answers, certainty, tolerance)
 *
 * The definition helper comes from `lib/tool.js`, an API-identical copy of
 * the harness `defineTool` (see the validator plugin for the rationale).
 *
 * @module theocompass-authoring
 */

import { defineTool } from './lib/tool.js';
import {
  COMMENT_MAX,
  DENOMINATION_DEFAULT_SCOPE,
  DENOMINATION_SCOPES,
  PHASES,
  approvedUnapplied,
  applyDecisions,
  commentedCount,
  normalizeEntityId,
  normalizeItems,
  normalizeScope,
  parseTaskKey,
  phaseInfo,
  scoreBuckets,
  summarize,
  taskKeyOf,
} from './lib/checklist.js';
import { beginReview, listReviews, readBatch, readReview, writeBatch, writeReview } from './lib/store.js';
import {
  missingTargets,
  planDenomination,
  planQuestionContent,
  planQuestionHidden,
} from './lib/apply.js';
import { createAdminClient, resolveAdminConfig } from './lib/admin-client.js';
import {
  BATCH_STATUS_LABELS,
  MAX_AWAITING_REVIEW,
  batchEntryStatus,
  normalizeBatchEntities,
} from './lib/batch.js';
import { buildBatchPages, san } from './lib/render.js';

export const name = 'theocompass-authoring';
export const inject = ['tools'];

/** Review item schema shared by every tool output. */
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
    comment: { type: 'string' },
  },
};

/** Review schema. */
const REVIEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    taskKey: { type: 'string', required: true },
    phase: { type: 'string', required: true },
    entity: { type: 'string', required: true },
    id: { type: 'string', required: true },
    scope: { type: 'string' },
    title: { type: 'string', required: true },
    ruleSection: { type: 'string', required: true },
    createdAt: { type: 'string', required: true },
    updatedAt: { type: 'string', required: true },
    note: { type: 'string' },
    items: { type: 'array', required: true, items: ITEM_SCHEMA },
  },
};

/**
 * Workspace root of the calling session.
 * @param {any} exec Tool execution context.
 * @returns {string}
 */
function workspaceOf(exec) {
  const cwd = exec?.agent?.session?.header?.cwd;
  return typeof cwd === 'string' && cwd !== '' ? cwd : process.cwd();
}

/**
 * Human-readable digest of a review.
 * @param {object} review Review.
 * @returns {string}
 */
function describeReview(review) {
  const s = summarize(review.items);
  const b = scoreBuckets(review.items);
  return [
    `${review.taskKey} — ${review.title}`,
    `items: ${review.items.length} (change ${s.change}, keep ${s.keep}; implement ${s.implement}, not_implement ${s.not_implement}, pending ${s.pending}, applied ${s.applied}; commented ${commentedCount(review.items)})`,
    `attention (score /10, higher = closer read): high(7-10) ${b.high}, medium(4-6) ${b.medium}, low(0-3) ${b.low}${b.unscored ? `, unscored ${b.unscored}` : ''}`,
    ...(typeof review.note === 'string' && review.note.trim() !== '' ? [`reviewer note: ${review.note}`] : []),
    `rules: ${review.ruleSection}`,
  ].join('\n');
}

/**
 * Load a review or fail with a clear message.
 * @param {string} cwd Workspace root.
 * @param {unknown} taskKey Task key.
 * @returns {Promise<object>}
 */
async function requireReview(cwd, taskKey) {
  const parsed = parseTaskKey(taskKey);
  if (!parsed.ok) throw new Error(parsed.error);
  const canonicalKey = taskKeyOf(parsed.phase, parsed.id, parsed.scope);
  const review = await readReview(cwd, canonicalKey);
  if (review === null) {
    throw new Error(`No review exists for "${canonicalKey}" yet. Call tc_authoring_begin first.`);
  }
  return review;
}

/** Load a batch or fail with a clear message. */
async function requireBatch(cwd, batchId) {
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

/**
 * Derived status, review files and page plan of a batch.
 * @param {string} cwd Workspace root.
 * @param {object} batch Batch.
 */
async function viewBatch(cwd, batch) {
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

/** Human-readable digest of a batch. */
function describeBatch(batch, view) {
  const lines = [
    `Batch ${batch.id} — ${batch.phase} — ${batch.entities.length} entit${batch.entities.length === 1 ? 'y' : 'ies'} (max ${MAX_AWAITING_REVIEW} workers / ${MAX_AWAITING_REVIEW} awaiting review).`,
    ...view.entries.map((entry) => `- ${entry.taskKey}: ${entry.status} (${entry.itemCount} items; decided ${entry.implement + entry.not_implement}, pending ${entry.pending}, applied ${entry.applied})${entry.error ? ` — ${entry.error}` : ''}`),
  ];
  if (view.pageError) lines.push(`Page plan problem: ${view.pageError}`);
  else if (view.pages.length > 0) lines.push(`Review pages: ${view.pages.map((p) => `page ${p.page}: ${p.taskKeys.join(', ')}`).join(' | ')}`);
  return lines.join('\n');
}

/** Interpret one genui submit field value for a decision control. */
function parseDecisionField(value) {
  if (typeof value !== 'string') return { skip: true };
  const normalized = value.trim().toLowerCase();
  if (normalized === '' || normalized === 'pending') return { skip: true };
  if (normalized === 'implement') return { decision: 'implement' };
  if (normalized === 'not implement' || normalized === 'not_implement') return { decision: 'not_implement' };
  return { error: `unknown decision value "${value}" (expected "Implement" or "Not implement").` };
}

const TARGET_GRAMMAR =
  'Targets: question-content -> question:text or option:<OPTION_ID>:answer_text|description|theological_label; ' +
  'question-hidden -> axis:<AxisKey> — ONE item per axis (12 items per question), value {hidden: 0-100 or "N/A", scoring: [{option_id, score}] for every option, 0-100 or "N/A"}; the dimension weight and that axis\'s answer scoring are reviewed, shown and decided together; ' +
  'denomination-data -> denomination:name|family|founded_year|region_origin|description|est_members_global|is_active or ' +
  'answer:<QUESTION_ID>:answer_text|certainty|tolerance|option_ids.';

const PHASE_NAMES = Object.keys(PHASES);

/**
 * Activate the plugin.
 * @param {any} ctx Harness context.
 * @param {unknown} config Plugin config (`baseUrl` optional).
 * @returns {void}
 */
export function apply(ctx, config) {
  const pluginConfig = config ?? {};

  ctx.tools.register(
    defineTool({
      name: 'tc_authoring_begin',
      description:
        'Start or resume the single-entity, single-stage TheoCompass authoring review. The phase is one of ' +
        PHASE_NAMES.join(', ') +
        ' (always worked in that order, one question or denomination at a time). Creates the review file for exactly this phase + id ' +
        '(plus scope for denomination-data), ' +
        'or returns the existing review with its items and decisions intact (never resets a review). ' +
        'For denomination-data pass scope to slice the review: "all" (default: profile + every mode), "metadata" (profile only), ' +
        '"quick" (quick-mode questions), "standard-extra" (standard minus quick), "deep-extra" (deep minus standard and quick). ' +
        'Call this first; then draft the proposals and record them with tc_authoring_checklist_save.',
      parameters: {
        phase: { type: 'string', description: `One of: ${PHASE_NAMES.join(', ')}.`, required: true },
        id: { type: 'string', description: 'Question id (e.g. GOD_01) or denomination id (e.g. DENOM_001), matching the phase.', required: true },
        scope: {
          type: 'string',
          description:
            'denomination-data only: one of ' + Object.keys(DENOMINATION_SCOPES).join(', ') + ' (default "all"). Not allowed for question phases.',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean', required: true },
            created: { type: 'boolean', required: true },
            taskKey: { type: 'string', required: true },
            phase: { type: 'string', required: true },
            entity: { type: 'string', required: true },
            id: { type: 'string', required: true },
            scope: { type: 'string' },
            review: { ...REVIEW_SCHEMA, required: true },
            summary: { type: 'string', required: true },
          },
        },
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 30_000,
      isConcurrencySafe: false,
      async execute(args, exec) {
        const info = phaseInfo(args.phase);
        if (info === null) {
          throw new Error(`Unknown phase "${args.phase}". Use one of: ${PHASE_NAMES.join(', ')}.`);
        }
        const id = normalizeEntityId(args.id);
        if (id === null) {
          throw new Error('id must be a single question or denomination id such as "GOD_01" or "DENOM_001".');
        }
        const isDenomination = args.phase === 'denomination-data';
        if (!isDenomination && args.scope !== undefined) {
          throw new Error('scope only applies to denomination-data reviews; drop it for question phases.');
        }
        const scoped = normalizeScope(args.scope);
        if (!scoped.ok) throw new Error(scoped.error);
        const scope = isDenomination ? scoped.scope : null;
        const cwd = workspaceOf(exec);
        const { review, created } = await beginReview(cwd, args.phase, id, scope ?? undefined);
        return {
          ok: true,
          created,
          taskKey: review.taskKey,
          phase: review.phase,
          entity: review.entity,
          id: review.id,
          ...(review.scope === undefined ? {} : { scope: review.scope }),
          review,
          summary: `${created ? 'Created' : 'Resumed'} review ${review.taskKey}.\n${describeReview(review)}\nStage rules: ${review.ruleSection}`,
        };
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: 'tc_authoring_checklist_save',
      description:
        'Replace the complete checklist of one authoring review — EVERY piece of data in scope, no item cap. ' +
        'Items: {key, target, label, kind: "change"|"keep", score: integer 0-10 review-attention (0-3 skim, 4-6 quick check, 7-10 close read), before, value, rationale, sources}. ' +
        'Rationale is at most 50 words (counted on whitespace): say what was checked and why the value is right; longer rationales are rejected. ' +
        'Items scored 0-3 are skimmable and are rendered as a plain list, never as checklist cards; only items scored 4-10 get Implement / Not implement controls. ' +
        'review mode lists passing data as "keep"; "change" items carry before/value/rationale/sources. generate mode: every piece is a "change" with value, rationale, sources. ' +
        'Accuracy: never keep or accept a value just because it sits in a plausible band — check the actual numbers. For question-hidden judge answer scoring and hidden weights together ' +
        'against docs/DATA_AUTHORING_RULES.md §2.2-2.4: answer scores must match each option\'s operative claim in its full description (not its label or tone) and the gaps between positions; hidden weights must match the axis spread; the culture axis is scored against contemporary culture; a secondary but real axis stays at a lower positive weight rather than being dropped; ' +
        'and distinct levels (set the hidden weight to the single base value judged once; genuine ties are allowed when options share a stance, and lower the weight only through fewer distinct levels and reduced spread — no separate tie formula or discount; every positive weight counts, including below 50; all tied = N/A). The ≤50-word rationale states those checks, lists any tie groups and why the remaining levels and spread justify the base. ' +
        'For question-hidden the checklist has exactly 12 items, one per axis (target axis:<AxisKey>), each carrying that axis\'s hidden weight AND its full answer-scoring list together — the card shows both, and the user decides on the pair as one item; never split them into separate scoring:/hidden: items. ' +
        'The user decides Implement/Not implement via the checklist; record with tc_authoring_checklist_decide. Re-saving keeps decision/comment when target, before and value are unchanged. ' +
        TARGET_GRAMMAR,
      parameters: {
        taskKey: { type: 'string', description: 'Task key returned by tc_authoring_begin, e.g. "question-content:GOD_01".', required: true },
        items: {
          type: 'array',
          description: 'Complete checklist — every piece of data in scope, no cap. Each: {key, target, label, kind, score (0-10 integer, higher = more review attention), before, value, rationale (≤50 words), sources}. Items scored 0-3 render as a plain list, not cards.',
          required: true,
          items: { type: 'object' },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean', required: true },
            taskKey: { type: 'string', required: true },
            review: { ...REVIEW_SCHEMA, required: true },
            summary: { type: 'string', required: true },
          },
        },
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 30_000,
      isConcurrencySafe: false,
      async execute(args, exec) {
        const cwd = workspaceOf(exec);
        const parsed = parseTaskKey(args.taskKey);
        if (!parsed.ok) throw new Error(parsed.error);
        // Requiring an existing review keeps a typo in the task key from
        // silently creating a stray checklist.
        const existing = await requireReview(cwd, args.taskKey);
        const normalized = normalizeItems(args.items);
        if (!normalized.ok) throw new Error(`Checklist not saved:\n- ${normalized.errors.join('\n- ')}`);
        // Keep the reviewer work when an assistant re-saves a checklist: an
        // item that still proposes the same value keeps its decision and
        // comment; a changed proposal goes back to pending but keeps the note.
        const previous = new Map(existing.items.map((item) => [item.key, item]));
        const items = normalized.items.map((item) => {
          const prev = previous.get(item.key);
          if (prev === undefined) return item;
          const unchanged =
            prev.target === item.target &&
            prev.kind === item.kind &&
            JSON.stringify(prev.before) === JSON.stringify(item.before) &&
            JSON.stringify(prev.value) === JSON.stringify(item.value);
          return {
            ...item,
            comment: typeof prev.comment === 'string' ? prev.comment : '',
            ...(unchanged
              ? { decision: prev.decision ?? 'pending', appliedAt: prev.appliedAt ?? null }
              : { decision: 'pending', appliedAt: null }),
          };
        });
        const review = await writeReview(cwd, { ...existing, items });
        return {
          ok: true,
          taskKey: review.taskKey,
          review,
          summary: `Saved ${review.items.length} checklist item(s) for ${review.taskKey}.\n${describeReview(review)}`,
        };
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: 'tc_authoring_checklist_get',
      description: 'Read the current checklist of one authoring review (items, proposed values, rationales, sources, score (0-10 review attention), decisions, appliedAt).',
      parameters: {
        taskKey: { type: 'string', description: 'Task key, e.g. "question-hidden:GOD_01".', required: true },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean', required: true },
            taskKey: { type: 'string', required: true },
            review: { ...REVIEW_SCHEMA, required: true },
            summary: { type: 'string', required: true },
          },
        },
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 30_000,
      isConcurrencySafe: true,
      async execute(args, exec) {
        const cwd = workspaceOf(exec);
        const review = await requireReview(cwd, args.taskKey);
        return { ok: true, taskKey: review.taskKey, review, summary: describeReview(review) };
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: 'tc_authoring_checklist_decide',
      description:
        'Record the user\'s per-item review decisions for one checklist. Pass decisions as an object mapping item key -> "implement" or "not_implement" ' +
        '(or "pending" to reset), or -> {decision?: "implement"|"not_implement"|"pending", comment?: "..."} to also store the reviewer comment ' +
        'for that item (a comment alone leaves the decision unchanged). A top-level "note" stores the reviewer overall comment on the checklist. ' +
        'Keys that were not sent keep their current decision and comment. Call this whenever the user submits the interactive checklist, ' +
        'then report the resulting counts and apply only when the user is done deciding. ' +
        'Skimmed items listed (not carded) are recorded as implement unless the user\'s overall note asks for detail or another decision.',
      parameters: {
        taskKey: { type: 'string', description: 'Task key, e.g. "question-content:GOD_01" or "denomination-data:quick:DENOM_001".', required: true },
        decisions: {
          type: 'object',
          description: 'Map of item key -> "implement" | "not_implement" | "pending" | {decision?, comment?}.',
          required: true,
        },
        note: { type: 'string', description: `Optional reviewer comment on the whole checklist (max ${COMMENT_MAX} characters).` },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean', required: true },
            taskKey: { type: 'string', required: true },
            review: { ...REVIEW_SCHEMA, required: true },
            summary: { type: 'string', required: true },
          },
        },
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 30_000,
      isConcurrencySafe: false,
      async execute(args, exec) {
        const cwd = workspaceOf(exec);
        const review = await requireReview(cwd, args.taskKey);
        const result = applyDecisions(review.items, args.decisions);
        if (!result.ok) throw new Error(`Decisions not recorded:\n- ${result.errors.join('\n- ')}`);
        let note = review.note;
        if (args.note !== undefined) {
          if (typeof args.note !== 'string') throw new Error('note must be a string.');
          const trimmed = args.note.trim();
          if (trimmed.length > COMMENT_MAX) throw new Error(`note is longer than ${COMMENT_MAX} characters.`);
          note = trimmed;
        }
        const next = await writeReview(cwd, { ...review, ...(note === undefined ? {} : { note }), items: result.items });
        return { ok: true, taskKey: next.taskKey, review: next, summary: `Recorded decisions.\n${describeReview(next)}` };
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: 'tc_authoring_apply',
      description:
        'Write the items the user marked "implement" (and not yet applied) to the TheoCompass admin API and mark them applied. ' +
        'Only approved items are sent; "pending" and "not_implement" items are never written. Supports question-content, question-hidden and denomination-data targets. ' +
        'For denomination-data the checklist must cover the review scope (profile only, quick, standard-extra, deep-extra, or all); applying refuses while any target in scope is missing. ' +
        'Needs the admin API base (plugin config baseUrl, THEOCOMPASS_API_BASE, or default local http://127.0.0.1:8787) and, for a deployed API, ' +
        'THEOCOMPASS_ADMIN_CODE in the workspace environment; loopback URLs fall back to the local wrangler dev code when the variable is unset. ' +
        'Set dryRun true to build the request body without sending it. After a successful apply, refresh the repository exports ' +
        '(the data pipeline D1 -> masters -> precomputed -> KV) before reporting completion.',
      parameters: {
        taskKey: { type: 'string', description: 'Task key whose approved items to apply.', required: true },
        dryRun: { type: 'boolean', description: 'When true, build and return the request body but send nothing.' },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean', required: true },
            taskKey: { type: 'string', required: true },
            dryRun: { type: 'boolean', required: true },
            applied: { type: 'array', required: true, items: { type: 'string' } },
            errors: { type: 'array', required: true, items: { type: 'object' } },
            request: {},
            response: {},
            review: { ...REVIEW_SCHEMA, required: true },
            summary: { type: 'string', required: true },
          },
        },
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 120_000,
      isConcurrencySafe: false,
      async execute(args, exec) {
        const cwd = workspaceOf(exec);
        const review = await requireReview(cwd, args.taskKey);
        const dryRun = args.dryRun === true;
        const pending = approvedUnapplied(review.items);
        if (pending.length === 0) {
          throw new Error(
            `No approved, unapplied items on ${review.taskKey}. Items marked implement: ${summarize(review.items).implement}; ` +
              'ask the user to mark items first (tc_authoring_checklist_decide).',
          );
        }
        // "keep" items approved by the user change nothing in the database:
        // they only record that the current value stays as it is.
        const keepItems = pending.filter((item) => item.kind === 'keep');
        const changeItems = pending.filter((item) => item.kind !== 'keep');
        const keepKeys = keepItems.map((item) => item.key);

        if (changeItems.length === 0) {
          if (dryRun) {
            return {
              ok: true,
              taskKey: review.taskKey,
              dryRun: true,
              applied: keepKeys,
              errors: [],
              request: null,
              response: null,
              review,
              summary: `Dry run: ${keepKeys.length} approved item(s) are "keep" — nothing would be written: ${keepKeys.join(', ')}`,
            };
          }
          const keptAt = new Date().toISOString();
          const keptKeys = new Set(keepKeys);
          const keptItems = review.items.map((item) => (keptKeys.has(item.key) ? { ...item, appliedAt: keptAt } : item));
          const nextKept = await writeReview(cwd, { ...review, items: keptItems });
          return {
            ok: true,
            taskKey: nextKept.taskKey,
            dryRun: false,
            applied: keepKeys,
            errors: [],
            request: null,
            response: null,
            review: nextKept,
            summary: `Kept ${keepKeys.length} approved item(s) as they are — nothing written.\n${describeReview(nextKept)}`,
          };
        }

        const admin = resolveAdminConfig(pluginConfig, process.env);
        if (!admin.hasAdminCode) {
          throw new Error(
            'THEOCOMPASS_ADMIN_CODE is not set in the workspace environment, so nothing could be written. ' +
              'Ask the user to export THEOCOMPASS_ADMIN_CODE before applying, or set baseUrl / THEOCOMPASS_API_BASE if the API is not at ' +
              `${admin.baseUrl}.`,
          );
        }
        const client = createAdminClient({ baseUrl: admin.baseUrl, adminCode: admin.adminCode });

        let plan;
        let record;
        if (review.phase === 'question-content') {
          const got = await client.request('GET', `/api/admin/questions/${encodeURIComponent(review.id)}`);
          if (!got.ok) throw new Error(`Could not read question ${review.id}: ${got.error ?? 'unknown error'}`);
          record = got.body.record;
          plan = planQuestionContent(review.id, record, changeItems);
        } else if (review.phase === 'question-hidden') {
          const got = await client.request('GET', `/api/admin/questions/${encodeURIComponent(review.id)}`);
          if (!got.ok) throw new Error(`Could not read question ${review.id}: ${got.error ?? 'unknown error'}`);
          record = got.body.record;
          plan = planQuestionHidden(review.id, record, changeItems);
        } else {
          const got = await client.request('GET', `/api/admin/denominations/${encodeURIComponent(review.id)}`);
          if (!got.ok) throw new Error(`Could not read denomination ${review.id}: ${got.error ?? 'unknown error'}`);
          record = got.body.data;
          plan = planDenomination(review.id, record, changeItems);
        }

        // A checklist that leaves out a piece of data cannot be trusted as a
        // complete review, so refuse to write until the gap is filled in.
        const scopeCheck = normalizeScope(review.scope);
        const scope = scopeCheck.ok ? scopeCheck.scope : DENOMINATION_DEFAULT_SCOPE;
        const omitted = missingTargets(review.phase, record, review.items, scope);
        if (omitted.length > 0) {
          const errors = omitted.map((target) => ({ key: '', message: `checklist omits ${target}; list every piece of data in scope before applying.` }));
          const summary = `Nothing written — the checklist omits ${omitted.length} target(s): ${omitted.join(', ')}`;
          return { ok: false, taskKey: review.taskKey, dryRun, applied: [], errors, request: null, response: null, review, summary };
        }

        if (!plan.ok) {
          const errors = plan.errors;
          const summary = `Nothing written — ${errors.length} problem(s) in the approved items:\n- ` + errors.map((e) => `${e.key ? e.key + ': ' : ''}${e.message}`).join('\n- ');
          return { ok: false, taskKey: review.taskKey, dryRun, applied: [], errors, request: null, response: null, review, summary };
        }

        // Plans may need several sequential admin requests (question-hidden saves the
        // answer-scoring matrix through /scoring and the hidden weights through /hidden).
        const requests = plan.requests ?? [{ method: plan.method, path: plan.path, body: plan.body, applied: plan.applied }];
        const request =
          requests.length === 1
            ? { method: requests[0].method, path: requests[0].path, body: requests[0].body }
            : requests.map((step) => ({ method: step.method, path: step.path, body: step.body }));
        if (dryRun) {
          return {
            ok: true,
            taskKey: review.taskKey,
            dryRun: true,
            applied: [...plan.applied.map((item) => item.key), ...keepKeys],
            errors: [],
            request,
            response: null,
            review,
            summary:
              `Dry run: would send ${requests.length === 1 ? `${requests[0].method} ${requests[0].path}` : requests.map((s) => `${s.method} ${s.path}`).join(' then ')}` +
              ` with ${plan.applied.length} approved change(s) and keep ${keepKeys.length} as is: ${[...plan.applied.map((i) => i.key), ...keepKeys].join(', ')}`,
          };
        }

        const steps = [];
        let failure = null;
        let failedAt = -1;
        for (let i = 0; i < requests.length; i++) {
          const step = requests[i];
          const sent = await client.request(step.method, step.path, step.body);
          steps.push({ method: step.method, path: step.path, ok: sent.ok === true, status: sent.status ?? null });
          if (!sent.ok) {
            failure = sent;
            failedAt = i;
            break;
          }
        }
        if (failure !== null) {
          const errors = failure.errors && failure.errors.length > 0 ? failure.errors : [{ key: '', message: failure.error ?? 'admin API rejected the request' }];
          const accepted = steps.filter((s) => s.ok).map((s) => `${s.method} ${s.path}`).join(', ');
          const summary =
            (failedAt === 0 && requests.length === 1 ? 'Nothing applied' : `Stopped at request ${failedAt + 1} of ${requests.length}; ${accepted ? `accepted before the failure: ${accepted} — those writes may already be saved; retrying is safe (idempotent PATCH)` : 'nothing was written'}`) +
            ` — the admin API rejected ${requests[failedAt].method} ${requests[failedAt].path} (HTTP ${failure.status}): ${failure.error ?? 'unknown error'}`;
          return { ok: false, taskKey: review.taskKey, dryRun: false, applied: [], errors, request, response: { steps }, review, summary };
        }

        const appliedAt = new Date().toISOString();
        const keys = new Set([...plan.applied.map((item) => item.key), ...keepKeys]);
        const items = review.items.map((item) => (keys.has(item.key) ? { ...item, appliedAt } : item));
        const next = await writeReview(cwd, { ...review, items });
        return {
          ok: true,
          taskKey: next.taskKey,
          dryRun: false,
          applied: [...keys],
          errors: [],
          request,
          response: { ok: true, status: steps[steps.length - 1].status, steps },
          review: next,
          summary:
            `Applied ${plan.applied.length} approved change(s) to ${review.phase} ${review.id} through the admin API` +
            (keepKeys.length > 0 ? ` and kept ${keepKeys.length} item(s) as they are` : '') +
            `.\n${describeReview(next)}\nNext: refresh the exports / precomputed data per docs/DATA_AUTHORING_RULES.md before reporting completion.`,
        };
      },
    }),
  );

  const batchOutputSchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      ok: { type: 'boolean', required: true },
      batchId: { type: 'string', required: true },
      batch: { type: 'object', required: true },
      entries: { type: 'array', required: true, items: { type: 'object' } },
      pages: { type: 'array', required: true, items: { type: 'object' } },
      summary: { type: 'string', required: true },
    },
  };

  ctx.tools.register(
    defineTool({
      name: 'tc_authoring_batch_begin',
      description:
        'Start a parallel authoring batch: up to 4 entities of ONE stage (question-content, question-hidden or denomination-data), one independent worker per entity. ' +
        'Creates (or resumes) one review skeleton per entity and never resets an existing review. Rules enforced here: same phase only; duplicate task keys rejected; denomination slices of the same denomination must be disjoint (' +
        Object.keys(DENOMINATION_SCOPES).join(', ') +
        '); at most 4 entities per batch; at most 4 reviews may await the reviewer\'s decision at a time (pending reviews outside this batch + new entities). ' +
        'Afterwards spawn at most one worker per entity and give each worker ONLY its own taskKey, its own entity rows and the pinned rules version — never sibling outputs. ' +
        'Workers resume with tc_authoring_begin, read/compute for their entity only, write only their own review checklist, and never call apply. ' +
        'Report worker progress with tc_authoring_batch_mark; render the merged paginated review with scripts/render-batch.mjs and record page submissions with tc_authoring_batch_decide. Apply stays serial, one entity at a time, via tc_authoring_apply.',
      parameters: {
        phase: { type: 'string', description: `One of: ${PHASE_NAMES.join(', ')}. All entities in the batch share this phase.`, required: true },
        entities: {
          type: 'array',
          description: '1–4 entity ids (e.g. ["GOD_01","GOD_02"]) or objects { id, scope? }; scope is only for denomination-data.',
          required: true,
          items: {},
        },
      },
      output: {
        schema: batchOutputSchema,
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 30_000,
      isConcurrencySafe: false,
      async execute(args, exec) {
        const cwd = workspaceOf(exec);
        const normalized = normalizeBatchEntities(args.phase, args.entities);
        if (!normalized.ok) throw new Error(`Batch not created:\n- ${normalized.errors.join('\n- ')}`);
        const batchKeys = new Set(normalized.entities.map((entry) => entry.taskKey));
        const existing = await listReviews(cwd);
        const pendingOutside = existing
          .filter((review) => Array.isArray(review.items) && review.items.length > 0 && summarize(review.items).pending > 0 && !batchKeys.has(review.taskKey))
          .map((review) => review.taskKey);
        const awaiting = pendingOutside.length + normalized.entities.length;
        if (awaiting > MAX_AWAITING_REVIEW) {
          throw new Error(
            `Batch not created: at most ${MAX_AWAITING_REVIEW} reviews may await your decision at a time. ` +
              `${pendingOutside.length} other review(s) are still pending (${pendingOutside.join(', ')}); this batch would add ${normalized.entities.length}. ` +
              'Finish or decide older reviews first, or start a smaller batch.',
          );
        }
        const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
        let id = null;
        for (let attempt = 0; attempt < 20 && id === null; attempt++) {
          const candidate = `batch-${stamp}-${Math.random().toString(36).slice(2, 6)}`;
          if ((await readBatch(cwd, candidate)) === null) id = candidate;
        }
        if (id === null) throw new Error('Could not allocate a batch id; try again.');
        for (const entity of normalized.entities) {
          await beginReview(cwd, entity.phase, entity.id, entity.scope);
        }
        const now = new Date().toISOString();
        const batch = await writeBatch(cwd, {
          id,
          phase: normalized.phase,
          entities: normalized.entities.map((entry) => ({ ...entry, state: 'queued' })),
          createdAt: now,
          updatedAt: now,
        });
        const view = await viewBatch(cwd, batch);
        const active = view.entries.length;
        const summary = [
          `Created batch ${batch.id} — ${batch.phase} — ${active} entit${active === 1 ? 'y' : 'ies'} (worker limit ${MAX_AWAITING_REVIEW}).`,
          ...view.entries.map((entry) => `- ${entry.taskKey}: ${BATCH_STATUS_LABELS[entry.status] ?? entry.status}`),
          'Next: spawn at most one worker per entity (max 4 in flight), each with only its taskKey, its own rows and the pinned rules version; workers must not see sibling outputs. ' +
            'Set each to running with tc_authoring_batch_mark. When checklists are saved, render the merged paginated view with: node plugins/theocompass-authoring/scripts/render-batch.mjs ' + batch.id + ' (add --page N for one page spec).',
        ].join('\n');
        return { ok: true, batchId: batch.id, batch, entries: view.entries, pages: view.pages, summary };
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: 'tc_authoring_batch_mark',
      description:
        'Report a worker\'s explicit state for one entity of a batch: queued, running, or failed (with an error message). ' +
        'Successful progress is NOT reported here — it is derived from the review (queued → running → needs_review → partially_decided → ready_to_apply → applied, or decided when nothing is approved). ' +
        'Mark failed only after the retry budget is exhausted, so the batch status board shows it until a fresh worker is assigned.',
      parameters: {
        batchId: { type: 'string', description: 'Batch id returned by tc_authoring_batch_begin.', required: true },
        taskKey: { type: 'string', description: 'Entity taskKey inside this batch.', required: true },
        state: { type: 'string', description: 'queued | running | failed', required: true },
        error: { type: 'string', description: 'Required for failed: short reason the worker gave up.' },
      },
      output: {
        schema: batchOutputSchema,
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 30_000,
      isConcurrencySafe: false,
      async execute(args, exec) {
        const cwd = workspaceOf(exec);
        const batch = await requireBatch(cwd, args.batchId);
        const allowed = new Set(['queued', 'running', 'failed']);
        if (!allowed.has(args.state)) throw new Error(`state must be one of: ${[...allowed].join(', ')}.`);
        if (args.state === 'failed' && (typeof args.error !== 'string' || args.error.trim() === '')) {
          throw new Error('error is required when state is "failed".');
        }
        const index = batch.entities.findIndex((entry) => entry.taskKey === args.taskKey);
        if (index < 0) throw new Error(`"${String(args.taskKey)}" is not an entity of batch ${batch.id}.`);
        const entities = batch.entities.map((entry, i) =>
          i === index
            ? {
                ...entry,
                state: args.state,
                ...(args.state === 'failed' ? { error: args.error.trim() } : {}),
                ...(args.state === 'failed' ? {} : { error: undefined }),
              }
            : entry,
        ).map((entry) => {
          if (entry.error !== undefined) return entry;
          const { error: _drop, ...rest } = entry;
          return rest;
        });
        const next = await writeBatch(cwd, { ...batch, entities });
        const view = await viewBatch(cwd, next);
        return { ok: true, batchId: next.id, batch: next, entries: view.entries, pages: view.pages, summary: `Marked ${args.taskKey} as ${args.state}.\n${describeBatch(next, view)}` };
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: 'tc_authoring_batch_get',
      description:
        'Read a batch status board: every entity with its derived status (queued, running, needs_review, partially_decided, ready_to_apply, applied, decided, failed), item counts, and the merged review page plan (which entities share each page).',
      parameters: {
        batchId: { type: 'string', description: 'Batch id returned by tc_authoring_batch_begin.', required: true },
      },
      output: {
        schema: batchOutputSchema,
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 30_000,
      isConcurrencySafe: true,
      async execute(args, exec) {
        const cwd = workspaceOf(exec);
        const batch = await requireBatch(cwd, args.batchId);
        const view = await viewBatch(cwd, batch);
        return { ok: true, batchId: batch.id, batch, entries: view.entries, pages: view.pages, summary: describeBatch(batch, view) };
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: 'tc_authoring_batch_decide',
      description:
        'Record a submitted merged review page for a batch. Pass the genui action\'s fields object unchanged (field ids are prefixed e<index>_ per batch entity: e0_d_<sanitized item key>, e0_c_<...>, e0_review_note). ' +
        'Routes each entity\'s fields to its own review and stores decisions/comments/notes separately per entity; blank decision fields are ignored; unknown or malformed values abort with nothing written. ' +
        'Skimmed items (score 0-3) have no controls: after a page submission, record them as implement with tc_authoring_checklist_decide unless the reviewer\'s overall note asks for details or a different decision. ' +
        'This only records the reviewer\'s decisions; applying stays a separate serial step (tc_authoring_apply one entity at a time).',
      parameters: {
        batchId: { type: 'string', description: 'Batch id returned by tc_authoring_batch_begin.', required: true },
        fields: { type: 'object', description: 'The fields object from the [genui-action] save_batch_<batchId> submission.', required: true },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean', required: true },
            batchId: { type: 'string', required: true },
            recorded: { type: 'array', required: true, items: { type: 'object' } },
            summary: { type: 'string', required: true },
          },
        },
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 60_000,
      isConcurrencySafe: false,
      async execute(args, exec) {
        const cwd = workspaceOf(exec);
        const batch = await requireBatch(cwd, args.batchId);
        if (args.fields === null || typeof args.fields !== 'object' || Array.isArray(args.fields)) {
          throw new Error('fields must be the object from the genui submit action.');
        }
        const fieldEntries = Object.entries(args.fields);
        const errors = [];
        const writes = [];
        for (let index = 0; index < batch.entities.length; index++) {
          const entity = batch.entities[index];
          const prefix = `e${index}_`;
          const mine = fieldEntries.filter(([key]) => key.startsWith(prefix));
          if (mine.length === 0) continue;
          const review = await readReview(cwd, entity.taskKey);
          if (review === null) {
            errors.push(`${entity.taskKey}: review file is missing.`);
            continue;
          }
          const decisionKeys = new Map(review.items.map((item) => [`d_${san(item.key)}`, item.key]));
          const commentKeys = new Map(review.items.map((item) => [`c_${san(item.key)}`, item.key]));
          const decisions = {};
          let note;
          for (const [fieldKey, rawValue] of mine) {
            const rest = fieldKey.slice(prefix.length);
            if (rest === 'review_note') {
              if (typeof rawValue === 'string') note = rawValue;
              continue;
            }
            if (rest.startsWith('d_')) {
              const itemKey = decisionKeys.get(rest);
              if (itemKey === undefined) {
                errors.push(`${entity.taskKey}: unknown decision field "${fieldKey}".`);
                continue;
              }
              const parsed = parseDecisionField(rawValue);
              if (parsed.error) {
                errors.push(`${entity.taskKey}: ${fieldKey}: ${parsed.error}`);
                continue;
              }
              if (parsed.skip) continue;
              decisions[itemKey] = { ...(decisions[itemKey] ?? {}), decision: parsed.decision };
              continue;
            }
            if (rest.startsWith('c_')) {
              const itemKey = commentKeys.get(rest);
              if (itemKey === undefined) {
                errors.push(`${entity.taskKey}: unknown comment field "${fieldKey}".`);
                continue;
              }
              decisions[itemKey] = { ...(decisions[itemKey] ?? {}), comment: typeof rawValue === 'string' ? rawValue : String(rawValue ?? '') };
              continue;
            }
            // Other ids (if any) do not belong to decisions; ignore them.
          }
          if (errors.length > 0) continue;
          if (note !== undefined) {
            note = note.trim();
            if (note.length > COMMENT_MAX) {
              errors.push(`${entity.taskKey}: note is longer than ${COMMENT_MAX} characters.`);
              continue;
            }
          }
          if (Object.keys(decisions).length === 0 && note === undefined) continue;
          const applied = applyDecisions(review.items, decisions);
          if (!applied.ok) {
            errors.push(...applied.errors.map((message) => `${entity.taskKey}: ${message}`));
            continue;
          }
          writes.push({ entity, review, items: applied.items, note });
        }
        if (errors.length > 0) throw new Error(`Decisions not recorded:\n- ${errors.join('\n- ')}`);
        if (writes.length === 0) {
          throw new Error('No batch field values in fields matched this batch (expected ids like e0_d_<key>, e0_c_<key>, e0_review_note).');
        }
        const recorded = [];
        const lines = [];
        for (const write of writes) {
          const next = await writeReview(cwd, {
            ...write.review,
            ...(write.note === undefined ? {} : { note: write.note }),
            items: write.items,
          });
          const summary = describeReview(next);
          recorded.push({ taskKey: next.taskKey, summary, review: next });
          lines.push(summary);
        }
        return {
          ok: true,
          batchId: batch.id,
          recorded,
          summary: `Recorded decisions for ${recorded.length} entit${recorded.length === 1 ? 'y' : 'ies'} of batch ${batch.id}.\n${lines.join('\n')}`,
        };
      },
    }),
  );
}
