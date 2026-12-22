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
  DENOMINATION_SCOPES,
  PHASES,
  applyDecisions,
  commentedCount,
  normalizeEntityId,
  normalizeItems,
  normalizeReviewScope,
  normalizeScope,
  parseTaskKey,
  phaseInfo,
  scoreBuckets,
  summarize,
  taskKeyOf,
} from './lib/checklist.js';
import {
  beginReview,
  listReviews,
  readBatch,
  readBriefCache,
  readReview,
  writeBatch,
  writeBriefCache,
  writeReview,
} from './lib/store.js';
import { createAdminClient, isLocalBaseUrl, resolveAdminConfig } from './lib/admin-client.js';
import {
  BATCH_STATUS_LABELS,
  MAX_AWAITING_REVIEW,
  MAX_BATCH_ENTITIES,
  batchEntryStatus,
  normalizeBatchEntities,
} from './lib/batch.js';
import { autoApproveClean, buildBatchPages, san } from './lib/render.js';
import { checkAuthoringItems } from '../../shared/rules/authoring.js';
import { applyReview, applyReviewsAndRefresh, requireReview } from './lib/execute.js';
import { BRIEF_DIGEST_VERSION, ITEM_SCHEMA_TEXT, buildBrief } from './lib/brief.js';
import { runExportPipeline } from './lib/pipeline.js';
import { materializeSparseItems } from './lib/sparse.js';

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
    auto: { type: 'boolean' },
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
        'For denomination-data an explicit scope is REQUIRED — one slice at a time: "metadata" (7 profile fields), "quick" (30Q), "standard" (30Q, the questions standard adds beyond quick) or "deep" (65Q, the questions deep adds beyond standard). ' +
        'If the user has not named a scope, ask them; never default and never review all 125 questions at once. Aliases "standard-extra"/"deep-extra" are accepted; "all" is legacy read-only. ' +
        'Call this first; then record only changed or evidence-carrying targets with tc_authoring_checklist_save proposals (sparse save).',
      parameters: {
        phase: { type: 'string', description: `One of: ${PHASE_NAMES.join(', ')}.`, required: true },
        id: { type: 'string', description: 'Question id (e.g. GOD_01) or denomination id (e.g. DENOM_001), matching the phase.', required: true },
        scope: {
          type: 'string',
          description:
            'denomination-data only (REQUIRED there): "quick" (30Q), "standard" (30Q) or "deep" (65Q). Ask the user which mode; never default, never review all 125 questions at once. Not allowed for question phases.',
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
        const scoped = isDenomination ? normalizeReviewScope(args.scope) : { ok: true, scope: undefined };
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
        'Save the checklist of one authoring review. TWO MODES (pass exactly one): ' +
        'SPARSE `proposals` (PREFERRED, ~5-10x less output): [{target, value?, rationale?, sources?, score?, label?}] naming ONLY targets you change or that carry evidence/corrections; the server expands them into the complete checklist from the cached brief (call tc_authoring_context first). ' +
        'Omitted targets auto-keep their current value; a proposal without `value` keeps the current value (use it to attach citations). ' +
        'Change proposals need a rationale (≤50 words). score optional: defaults 5 for a change, 3 for evidence-only keep, 1 for auto-keep; passing 7-10 makes the item a user-facing card. ' +
        'For every answered denomination row attach evidence in its own proposal: {target:"answer:<QID>:answer_text", sources:[{title, url, strength}]} — at least one citable source per answered row, or the save fails. A silence row (blank answer_text, empty option_ids) needs evidence too: cite the source that explains the silence on its answer items (authoring_silence_uncited), and use answer_text: "" plus option_ids: [] together when clearing an existing answer. strength is one of primary | strong_secondary | secondary | contested (written) or use {title, inferred:true} for an inferred basis. Certainty caps are enforced: Certain needs primary/strong_secondary, Pretty Sure needs credible secondary, contested or inferred tops out at Leaning (authoring_certainty_cap). A hostile silence (Certain + Opposed) states Certain and needs primary/strong_secondary evidence; an apathetic silence (Not Sure + Discerning) never trips the cap. ' +
        'Full `items` mode (rarely needed): replace the complete checklist — EVERY piece of data in scope, no item cap: {key, target, label, kind: "change"|"keep", score: integer 0-10 review-attention (7-10 = judgment item shown as a card; below 7 = deterministic-clean and shown as a plain list line), before, value, rationale, sources}. ' +
        'Rationale is at most 50 words (counted on whitespace): say what was checked and why the value is right; longer rationales are rejected. ' +
        'Exception-based review: an item becomes a checklist card with Implement / Not implement controls only when its score is 7-10 or a hard deterministic rule error (severity "error", shared/rules/authoring.js) targets it; soft warnings (e.g. preferred length) and unscored legacy items never open a card. All other items are listed and auto-approved as Implement on submission unless the overall note is non-empty. ' +
        'review mode lists passing data as "keep"; "change" items carry before/value/rationale/sources. generate mode: every piece is a "change" with value, rationale, sources. ' +
        'Accuracy: never keep or accept a value just because it sits in a plausible band — check the actual numbers. For question-hidden judge answer scoring and hidden weights together ' +
        'against docs/DATA_AUTHORING_RULES.md §2.2-2.4: answer scores must match each option\'s operative claim in its full description (not its label or tone) and the gaps between positions; hidden weights must match the axis spread; the culture axis is scored against contemporary culture; a secondary but real axis stays at a lower positive weight rather than being dropped; ' +
        'and distinct levels (set the hidden weight to the single base value judged once; genuine ties are allowed when options share a stance, and lower the weight only through fewer distinct levels and reduced spread — no separate tie formula or discount; every positive weight counts, including below 50; all tied = N/A). The ≤50-word rationale states those checks, lists any tie groups and why the remaining levels and spread justify the base. ' +
        'For question-hidden the checklist has exactly 12 items, one per axis (target axis:<AxisKey>), each carrying that axis\'s hidden weight AND its full answer-scoring list together — the card shows both, and the user decides on the pair as one item; never split them into separate scoring:/hidden: items. ' +
        'Citation rules (denomination-data): every answered row and every silence row needs at least one citable source (http(s) URL, or {title, inferred: true}) on its answer_text/option_ids items (authoring_answer_uncited / authoring_silence_uncited); certainty and tolerance are not cited separately, so sources on answer:<QID>:certainty or :tolerance items are rejected (authoring_answer_label_cited). ' +
        'The user decides Implement/Not implement via the checklist; record with tc_authoring_checklist_decide. Re-saving keeps decision/comment when target, before and value are unchanged. ' +
        TARGET_GRAMMAR,
      parameters: {
        taskKey: { type: 'string', description: 'Task key returned by tc_authoring_begin, e.g. "question-content:GOD_01" or "denomination-data:quick:DENOM_001".', required: true },
        proposals: {
          type: 'array',
          description: 'PREFERRED sparse mode: only targets that change or carry evidence. Each: {target, value? (omit to keep current value), rationale? (required when value changes; ≤50 words), sources? [{title, url, strength} | {title, inferred: true}], score? 0-10, label?}. Server expands to every in-scope target as keep/change. Needs the cached brief from tc_authoring_context.',
          items: { type: 'object' },
        },
        items: {
          type: 'array',
          description: 'Complete checklist mode: every piece of data in scope, no cap. Each: {key, target, label, kind, score (0-10 integer, higher = more review attention), before, value, rationale (≤50 words), sources}. Items below 7 render as a plain list (no form controls) unless a hard rule error targets them; items scored 7-10 become cards.',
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
            warnings: { type: 'array', required: true, items: { type: 'object' } },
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
        const hasProposals = args.proposals !== undefined;
        const hasItems = args.items !== undefined;
        if (hasProposals === hasItems) {
          throw new Error('Checklist not saved: pass exactly one of `proposals` (sparse, preferred) or `items` (complete checklist).');
        }
        let rawItems = args.items;
        let sparseCount = null;
        if (hasProposals) {
          const cached = await readBriefCache(cwd, existing.taskKey);
          const cacheValid =
            cached !== null &&
            cached.digestVersion === BRIEF_DIGEST_VERSION &&
            cached.schema === ITEM_SCHEMA_TEXT &&
            cached.scope === (existing.scope ?? 'all') &&
            cached.phase === existing.phase;
          if (!cacheValid) {
            throw new Error(
              'Checklist not saved: sparse proposals need the current cached brief for this review. Call tc_authoring_context first (same phase, id and scope), then re-send the proposals.',
            );
          }
          const materialized = materializeSparseItems(cached, args.proposals);
          if (!materialized.ok) throw new Error(`Checklist not saved:\n- ${materialized.errors.join('\n- ')}`);
          rawItems = materialized.items;
          sparseCount = materialized.proposed;
        }
        const normalized = normalizeItems(rawItems);
        if (!normalized.ok) throw new Error(`Checklist not saved:\n- ${normalized.errors.join('\n- ')}`);
        // Deterministic §4 authoring checks (shared/rules/authoring.js): hard
        // errors reject the save with nothing persisted; warnings (preferred
        // length ranges) ride along in the result.
        const findings = checkAuthoringItems(existing.phase, normalized.items);
        const errors = findings.filter((f) => f.severity === 'error');
        const warnings = findings.filter((f) => f.severity !== 'error');
        if (errors.length > 0) {
          throw new Error(
            `Checklist not saved — ${errors.length} rule violation(s):\n- ` +
              errors.map((f) => `[${f.rule}] ${f.target}: ${f.message}`).join('\n- '),
          );
        }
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
            JSON.stringify(prev.value) === JSON.stringify(item.value) &&
            JSON.stringify(prev.sources ?? []) === JSON.stringify(item.sources ?? []);
          return {
            ...item,
            comment: typeof prev.comment === 'string' ? prev.comment : '',
            ...(unchanged
              ? { decision: prev.decision ?? 'pending', appliedAt: prev.appliedAt ?? null }
              : { decision: 'pending', appliedAt: null }),
          };
        });
        const review = await writeReview(cwd, { ...existing, items });
        const warningText = warnings.length > 0 ? `\nWarnings (non-blocking):\n- ` + warnings.map((f) => `[${f.rule}] ${f.target}: ${f.message}`).join('\n- ') : '';
        const modeText = sparseCount === null ? '' : ` (${sparseCount} proposal(s), ${review.items.length - sparseCount} auto-kept)`;
        return {
          ok: true,
          taskKey: review.taskKey,
          warnings,
          summary: `Saved ${review.items.length} checklist item(s)${modeText} for ${review.taskKey}.\n${describeReview(review)}${warningText}`,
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
        'Exception-based review: after decisions are applied, pending deterministic-clean items that were not explicitly decided in this call and are not carded (score >= 7, or targeted by a deterministic rule error) are automatically recorded as implement (auto: true) — unless the resulting overall note is non-empty, in which case listed items stay pending so the note can be handled.',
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
        const auto = autoApproveClean(review.phase, result.items, { decidedKeys: Object.keys(args.decisions ?? {}), note });
        const next = await writeReview(cwd, { ...review, ...(note === undefined ? {} : { note }), items: auto.items });
        const autoText =
          auto.autoApproved.length > 0
            ? ` Auto-approved ${auto.autoApproved.length} deterministic-clean listed item(s) as Implement.`
            : typeof note === 'string' && note.trim() !== ''
              ? ' Overall note present: listed items left pending for follow-up.'
              : '';
        return { ok: true, taskKey: next.taskKey, review: next, summary: `Recorded decisions.${autoText}\n${describeReview(next)}` };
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
        'Set dryRun true to build the request body without sending it. This tool does not refresh exports: after a successful single apply call ' +
        'tc_authoring_export (or apply several reviews with tc_authoring_apply_batch, which runs the existing export pipeline once).',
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
            appliedAt: { type: 'string', required: true },
            errors: { type: 'array', required: true, items: { type: 'object' } },
            request: {},
            response: {},
            summary: { type: 'string', required: true },
          },
        },
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 120_000,
      isConcurrencySafe: false,
      async execute(args, exec) {
        const cwd = workspaceOf(exec);
        return applyReview(cwd, args.taskKey, { dryRun: args.dryRun === true, pluginConfig });
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: 'tc_authoring_context',
      description:
        'One-call authoring brief for one entity (question-content, question-hidden or denomination-data): creates or resumes its review, ' +
        'then returns the in-scope current values, the exact target list to cover, the checklist item contract and a digest of the deterministic authoring rules — ' +
        'everything needed to draft the checklist, without reading the rules document or querying the admin API by shell. ' +
        'The record is read from the admin API (same base/code as tc_authoring_apply) and cached per review until the digest changes or refresh is true. ' +
        'For denomination-data an explicit scope is REQUIRED: "metadata" (7 profile fields), "quick" (30Q), "standard" (30Q) or "deep" (65Q) — ask the user which slice; never default, never review all 125 at once. ' +
        'After reading the brief, call tc_authoring_checklist_save with sparse `proposals` (only changed or evidence-carrying targets); never call tc_authoring_apply from a worker.',
      parameters: {
        phase: { type: 'string', description: `One of: ${PHASE_NAMES.join(', ')}.`, required: true },
        id: { type: 'string', description: 'Question id (e.g. GOD_01) or denomination id (e.g. DENOM_001), matching the phase.', required: true },
        scope: {
          type: 'string',
          description: 'denomination-data only (REQUIRED there): "quick" (30Q), "standard" (30Q) or "deep" (65Q). Ask the user; never default or review all 125 at once. Not allowed for question phases.',
        },
        refresh: { type: 'boolean', description: 'Ignore the cached brief and re-read the record from the admin API.' },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean', required: true },
            taskKey: { type: 'string', required: true },
            created: { type: 'boolean', required: true },
            phase: { type: 'string', required: true },
            title: { type: 'string', required: true },
            scope: { type: 'string', required: true },
            rules: { type: 'object', required: true },
            digest: { type: 'array', required: true, items: { type: 'string' } },
            record: { type: 'object', required: true },
            targets: { type: 'array', required: true, items: { type: 'string' } },
            schema: { type: 'string', required: true },
            cached: { type: 'boolean', required: true },
            summary: { type: 'string', required: true },
          },
        },
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 60_000,
      isConcurrencySafe: true,
      async execute(args, exec) {
        const info = phaseInfo(args.phase);
        if (info === null) {
          throw new Error(`Unknown phase "${args.phase}". Use one of: ${PHASE_NAMES.join(', ')}.`);
        }
        const id = normalizeEntityId(args.id);
        if (id === null) throw new Error('id must be a single question or denomination id such as "GOD_01" or "DENOM_001".');
        const isDenomination = args.phase === 'denomination-data';
        if (!isDenomination && args.scope !== undefined) throw new Error('scope only applies to denomination-data reviews; drop it for question phases.');
        const scoped = isDenomination ? normalizeReviewScope(args.scope) : { ok: true, scope: undefined };
        if (!scoped.ok) throw new Error(scoped.error);
        const scope = isDenomination ? scoped.scope : undefined;
        const cwd = workspaceOf(exec);
        const { review, created } = await beginReview(cwd, args.phase, id, scope);
        const key = review.taskKey;
        const cached = await readBriefCache(cwd, key);
        const cacheValid =
          cached !== null &&
          args.refresh !== true &&
          cached.digestVersion === BRIEF_DIGEST_VERSION &&
          cached.schema === ITEM_SCHEMA_TEXT &&
          cached.scope === (scope ?? 'all');
        let brief;
        let fromCache = false;
        if (cacheValid) {
          brief = cached;
          fromCache = true;
        } else {
          const admin = resolveAdminConfig(pluginConfig, process.env);
          if (!admin.hasAdminCode) {
            throw new Error(
              'THEOCOMPASS_ADMIN_CODE is not set in the workspace environment, so the current record cannot be read from the admin API. ' +
                `Ask the user to export THEOCOMPASS_ADMIN_CODE, or set baseUrl / THEOCOMPASS_API_BASE if the API is not at ${admin.baseUrl}.`,
            );
          }
          const client = createAdminClient({ baseUrl: admin.baseUrl, adminCode: admin.adminCode });
          let record;
          if (args.phase === 'denomination-data') {
            const got = await client.request('GET', `/api/admin/denominations/${encodeURIComponent(id)}`);
            if (!got.ok) throw new Error(`Could not read denomination ${id}: ${got.error ?? 'unknown error'}`);
            record = got.body.data;
          } else {
            const got = await client.request('GET', `/api/admin/questions/${encodeURIComponent(id)}`);
            if (!got.ok) throw new Error(`Could not read question ${id}: ${got.error ?? 'unknown error'}`);
            record = got.body.record;
          }
          const built = buildBrief({ phase: args.phase, id, scope, record });
          // Cache-validity metadata: read back on the next call to decide whether the cached brief is still current.
          brief = await writeBriefCache(cwd, key, {
            ...built,
            digestVersion: BRIEF_DIGEST_VERSION,
            schema: ITEM_SCHEMA_TEXT,
            scope: built.scope,
          });
        }
        const summary = [
          `${created ? 'Created' : 'Resumed'} review ${key} — ${brief.title}${fromCache ? ' (cached brief)' : ''}.`,
          ...brief.digest.map((line) => `- ${line}`),
          `Targets (${brief.targets.length}) — cover each exactly once: ${brief.targets.join(', ')}`,
          ITEM_SCHEMA_TEXT,
        ].join('\n');
        return {
          ok: true,
          created,
          taskKey: key,
          phase: brief.phase,
          title: brief.title,
          scope: brief.scope,
          rules: brief.rules,
          digest: brief.digest,
          record: brief.record,
          targets: brief.targets,
          schema: ITEM_SCHEMA_TEXT,
          cached: fromCache,
          summary,
        };
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: 'tc_authoring_apply_batch',
      description:
        'Apply several approved reviews serially in one call, then refresh the repository exports once. ' +
        'Give taskKeys (in order) or batchId (every entity of that batch). Each entity goes through the same guards as tc_authoring_apply ' +
        '(only approved, unapplied items; completeness; deterministic §4 preflight; admin API); a refused or failing entity is reported and the rest continue. ' +
        'After at least one successful write the export pipeline runs once: masters export (local D1 when the admin API base is loopback, remote otherwise) -> precomputed -> SQL seed. ' +
        'It never syncs or deploys remote D1/KV. Set refreshExports false to skip it, or dryRun true to plan only.',
      parameters: {
        taskKeys: {
          type: 'array',
          description: 'Task keys to apply, in order (e.g. ["question-content:GOD_01", "question-content:GOD_02"]).',
          items: { type: 'string' },
        },
        batchId: { type: 'string', description: 'Alternative to taskKeys: apply every entity of this batch, in batch order.' },
        dryRun: { type: 'boolean', description: 'When true, plan each entity but send nothing and skip exports.' },
        refreshExports: { type: 'boolean', description: 'Refresh the repository exports once after a successful write (default true).' },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean', required: true },
            dryRun: { type: 'boolean', required: true },
            results: { type: 'array', required: true, items: { type: 'object' } },
            exports: {},
            summary: { type: 'string', required: true },
          },
        },
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 900_000,
      isConcurrencySafe: false,
      async execute(args, exec) {
        const cwd = workspaceOf(exec);
        const hasKeys = Array.isArray(args.taskKeys) && args.taskKeys.length > 0;
        const hasBatch = typeof args.batchId === 'string' && args.batchId.trim() !== '';
        if (hasKeys === hasBatch) throw new Error('Give exactly one of taskKeys (non-empty array) or batchId.');
        let taskKeys;
        if (hasBatch) {
          const batch = await requireBatch(cwd, args.batchId);
          taskKeys = batch.entities.map((entity) => entity.taskKey);
        } else {
          if (!args.taskKeys.every((key) => typeof key === 'string' && key.trim() !== '')) {
            throw new Error('taskKeys must be non-empty task key strings.');
          }
          taskKeys = args.taskKeys;
        }
        return applyReviewsAndRefresh(cwd, taskKeys, {
          dryRun: args.dryRun === true,
          refreshExports: args.refreshExports !== false,
          pluginConfig,
        });
      },
    }),
  );

  ctx.tools.register(
    defineTool({
      name: 'tc_authoring_export',
      description:
        'Refresh the repository exports after approved data changes in one command: scripts/export_masters.py (D1 -> data/ masters, validated), ' +
        'scripts/build_precomputed.js (-> precomputed/denomination_profiles.json) and scripts/generate_sql_seed.py (-> theocompass-api/seed.sql), serially, stopping at the first failure. ' +
        'Uses --local for the masters export when the admin API base is loopback, the remote D1 otherwise. Never deploys or syncs remote D1/KV.',
      parameters: {},
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean', required: true },
            local: { type: 'boolean', required: true },
            skipped: { type: 'boolean' },
            reason: { type: 'string' },
            steps: { type: 'array', required: true, items: { type: 'object' } },
            changed: { type: 'array', required: true, items: { type: 'string' } },
            summary: { type: 'string', required: true },
          },
        },
        render: (_args, value) => [{ type: 'text', text: value.summary }],
      },
      timeoutMs: 900_000,
      isConcurrencySafe: false,
      async execute(_args, exec) {
        const cwd = workspaceOf(exec);
        const admin = resolveAdminConfig(pluginConfig, process.env);
        return runExportPipeline(cwd, { local: isLocalBaseUrl(admin.baseUrl), env: process.env });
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
        'Start a parallel authoring batch: up to ' + MAX_BATCH_ENTITIES + ' entities of ONE stage (question-content, question-hidden or denomination-data), one independent worker per entity. ' +
        'Creates (or resumes) one review skeleton per entity and never resets an existing review. Rules enforced here: same phase only; duplicate task keys rejected; denomination slices of the same denomination must be disjoint (' +
        Object.keys(DENOMINATION_SCOPES).join(', ') +
        '); at most ' + MAX_BATCH_ENTITIES + ' entities per batch; at most ' + MAX_AWAITING_REVIEW + ' reviews may await the reviewer\'s decision at a time (pending reviews outside this batch + new entities). ' +
        'Afterwards spawn at most one worker per entity and give each worker ONLY its own taskKey, its own entity rows and the pinned rules version — never sibling outputs. ' +
        'Workers resume with tc_authoring_begin, read/compute for their entity only, write only their own review checklist, and never call apply. ' +
        'Report worker progress with tc_authoring_batch_mark; render the merged paginated review with scripts/render-batch.mjs and record page submissions with tc_authoring_batch_decide. Apply stays serial, one entity at a time, via tc_authoring_apply.',
      parameters: {
        phase: { type: 'string', description: `One of: ${PHASE_NAMES.join(', ')}. All entities in the batch share this phase.`, required: true },
        entities: {
          type: 'array',
          description: `1–${MAX_BATCH_ENTITIES} entity ids (e.g. ["GOD_01","GOD_02"]) or objects { id, scope? }; scope is only for denomination-data.`,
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
          `Next: spawn at most one worker per entity (max ${MAX_BATCH_ENTITIES} in flight), each with only its taskKey, its own rows and the pinned rules version; workers must not see sibling outputs. ` +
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
        'A submission covers every entity on the merged page, so entities that contributed no field values at all (listed-only checklists) are still recorded: their listed deterministic-clean items are taken as Implement when their overall note is empty, while carded items stay pending. ' +
        'Exception-based review: listed deterministic-clean items have no controls and are automatically recorded as implement (auto: true) for every entity whose resulting overall note is empty, unless the item was explicitly decided in this submission; a non-empty overall note leaves that entity\'s listed items pending for follow-up. Carded items (score 7-10 or targeted by a deterministic rule error) keep their decision. ' +
        'This only records the reviewer\'s decisions; apply every approved review serially in one call with tc_authoring_apply_batch.',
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
        // The merged page holds the whole batch (at most 12 whole-entity checklists
        // fit the node budget), so a submission covers every entity on it. A clean
        // entity contributes no field values at all (its listed items have no
        // controls); it must still be recorded, or pressing Save would silently
        // skip it. Only unknown field ids mean the payload belongs to another batch.
        const unmatched = fieldEntries.filter(([key]) => {
          const match = /^e(\d+)_/.exec(key);
          return match === null || Number(match[1]) >= batch.entities.length;
        });
        if (unmatched.length > 0) {
          throw new Error(
            `No batch field values in fields matched this batch (unknown field id "${unmatched[0][0]}" — expected ids like e0_d_<key>, e0_c_<key>, e0_review_note).`,
          );
        }
        for (let index = 0; index < batch.entities.length; index++) {
          const entity = batch.entities[index];
          const prefix = `e${index}_`;
          const mine = fieldEntries.filter(([key]) => key.startsWith(prefix));
          const review = await readReview(cwd, entity.taskKey);
          if (review === null) {
            if (mine.length > 0) errors.push(`${entity.taskKey}: review file is missing.`);
            continue;
          }
          if (mine.length === 0 && (!Array.isArray(review.items) || review.items.length === 0)) {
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
          const applied = applyDecisions(review.items, decisions);
          if (!applied.ok) {
            errors.push(...applied.errors.map((message) => `${entity.taskKey}: ${message}`));
            continue;
          }
          const effectiveNote = note === undefined ? review.note ?? '' : note;
          const auto = autoApproveClean(review.phase, applied.items, { decidedKeys: Object.keys(decisions), note: effectiveNote });
          writes.push({ entity, review, items: auto.items, note, autoApproved: auto.autoApproved, autoPaused: auto.autoApproved.length === 0 && String(effectiveNote).trim() !== '' });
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
          const base = describeReview(next);
          const autoText =
            write.autoApproved.length > 0
              ? ` Auto-approved ${write.autoApproved.length} deterministic-clean listed item(s) as Implement.`
              : write.autoPaused
                ? ' Overall note present: listed items left pending for follow-up.'
                : '';
          recorded.push({ taskKey: next.taskKey, summary: base + autoText, review: next });
          lines.push(base + autoText);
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
