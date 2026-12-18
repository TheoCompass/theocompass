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
import { beginReview, readReview, writeReview } from './lib/store.js';
import {
  missingTargets,
  planDenomination,
  planQuestionContent,
  planQuestionHidden,
} from './lib/apply.js';
import { createAdminClient, resolveAdminConfig } from './lib/admin-client.js';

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

const TARGET_GRAMMAR =
  'Targets: question-content -> question:text or option:<OPTION_ID>:answer_text|description|theological_label; ' +
  'question-hidden -> scoring:<AxisKey> (value [{option_id, score}] for every option, score 0-100 or "N/A") AND hidden:<AxisKey> (value 0-100 or "N/A") — both kinds are required, one item each per axis; ' +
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
        'Replace the checklist items of one authoring review. The list must cover EVERY piece of data in scope for the task — nothing omitted, ' +
        'one item per piece, and there is no item cap. Two request modes: ' +
        '(1) review — check the existing data against the rules: every piece that already passes is listed too, as kind "keep" with value = current value ' +
        'and a short rationale (sources optional); pieces needing work are kind "change" with before, value, rationale and sources. ' +
        '(2) generate — write every piece freshly as kind "change" items, each with value, rationale and sources. ' +
        'Accuracy bar for question-hidden: classify an existing item as "keep" or approve a value only after checking it — never because it falls in a ' +
        'plausible or "decent" band. For every answer-scoring list check that the options\' relative order matches their stance and the size of each gap between consecutive positions; for every ' +
        'hidden-dimension weight check the actual number against that list\'s spread, levels and ties. Ties are allowed only when the options genuinely share a stance: all options tied ' +
        'drops the axis (N/A); any other tie pattern keeps the axis with a graded discount from the otherwise-earned base weight (one two-way tie modest, roughly 10-15 points; several ' +
        'two-way ties or one three-way tie significant, roughly 55-65% of the base; broad clusters a low positive weight, roughly 20-40). A weight below 50 is a valid weak signal when a ' +
        'real distinction remains. Rationale must state those checks, list the tie groups and show the discount calculation from the base weight. ' +
        'Each item: key (unique, stable), target (which piece of data), label (short human title), kind ("change" | "keep"), score (REQUIRED integer 0-10: ' +
        'review-attention score, higher = the reviewer should read closer; 0-3 safe to skim, 4-6 quick check, 7-10 read closely and decide), before (current ' +
        'value, for display), value (proposed value, or the current value for keep), rationale (why), sources (array of {title, url} or strings; required for ' +
        'change items in generate mode). Saved items start as decision "pending"; the user then marks each "implement" or "not_implement" in the ' +
        'checklist (optionally adding a comment per item) and you record that with tc_authoring_checklist_decide. Re-saving keeps the reviewer ' +
        'decision and comment for items whose target, before and value are unchanged. "implement" on a keep item means keep the current value as is (nothing is written). ' +
        TARGET_GRAMMAR,
      parameters: {
        taskKey: { type: 'string', description: 'Task key returned by tc_authoring_begin, e.g. "question-content:GOD_01".', required: true },
        items: {
          type: 'array',
          description: 'Complete checklist — every piece of data in scope, no cap. Each: {key, target, label, kind, score (0-10 integer, higher = more review attention), before, value, rationale, sources}.',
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
        'then report the resulting counts and apply only when the user is done deciding.',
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
        'Needs the admin API base (plugin config baseUrl, THEOCOMPASS_API_BASE, or the wrangler dev default http://127.0.0.1:8787) and the workspace environment variable ' +
        'THEOCOMPASS_ADMIN_CODE. Set dryRun true to build the request body without sending it. After a successful apply, refresh the repository exports ' +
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
}
