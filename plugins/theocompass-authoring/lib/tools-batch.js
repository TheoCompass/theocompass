import { COMMENT_MAX, DENOMINATION_SCOPES, applyDecisions, summarize } from './checklist.js';
import { beginReview, listReviews, readBatch, readReview, writeBatch, writeReview } from './store.js';
import { BATCH_STATUS_LABELS, MAX_AWAITING_REVIEW, MAX_BATCH_ENTITIES, normalizeBatchEntities } from './batch.js';
import { autoApproveClean, san } from './render.js';
import { reviewModeOf } from './mode.js';
import { BATCH_OUTPUT, PHASE_NAMES, describeBatch, describeReview, objectOutput, parseDecisionField, requireBatch, viewBatch, workspaceOf } from './tool-support.js';
export const batchTools = [
  {
    name: 'tc_authoring_batch_begin',
    description:
      'Start a parallel authoring batch: up to ' + MAX_BATCH_ENTITIES + ' entities of ONE stage (question-content, question-hidden or denomination-data), one independent worker per entity. ' +
      'As with single reviews, each entity\'s mode (review or generate) is derived from its own stored record when its worker calls tc_authoring_context — never passed by the caller. ' +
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
    output: BATCH_OUTPUT,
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
  },
  {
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
    output: BATCH_OUTPUT,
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
  },
  {
    name: 'tc_authoring_batch_get',
    description:
      'Read a batch status board: every entity with its derived status (queued, running, needs_review, partially_decided, ready_to_apply, applied, decided, failed), item counts, and the merged review page plan (which entities share each page).',
    parameters: {
      batchId: { type: 'string', description: 'Batch id returned by tc_authoring_batch_begin.', required: true },
    },
    output: BATCH_OUTPUT,
    isConcurrencySafe: true,
    async execute(args, exec) {
      const cwd = workspaceOf(exec);
      const batch = await requireBatch(cwd, args.batchId);
      const view = await viewBatch(cwd, batch);
      return { ok: true, batchId: batch.id, batch, entries: view.entries, pages: view.pages, summary: describeBatch(batch, view) };
    },
  },
  {
    name: 'tc_authoring_batch_decide',
    description:
      'Record a submitted merged review page for a batch. Pass the genui action\'s fields object unchanged (field ids are prefixed e<index>_ per batch entity: e0_d_<sanitized item key>, e0_c_<...>, e0_review_note). ' +
      'Routes each entity\'s fields to its own review and stores decisions/comments/notes separately per entity; blank decision fields are ignored; unknown or malformed values abort with nothing written. ' +
      'A submission covers every entity on the merged page, so entities that contributed no field values at all (listed-only checklists) are still recorded: their listed deterministic-clean items are taken as Implement when their overall note is empty, while carded items stay pending. ' +
      'Exception-based review: listed deterministic-clean items have no controls and are automatically recorded as implement (auto: true) for every entity whose resulting overall note is empty, unless the item was explicitly decided in this submission; a non-empty overall note leaves that entity\'s listed items pending for follow-up. Carded items (score 7-10 or targeted by a deterministic rule error) keep their decision. ' +
      'Generation auto-approval policy: question-content and question-hidden generation entities auto-approve nothing (every generated item stays pending for an explicit Implement); denomination-data generation entities follow the same auto-approve rule as reviews. ' +
      'This only records the reviewer\'s decisions; apply every approved review serially in one call with tc_authoring_apply_batch.',
    parameters: {
      batchId: { type: 'string', description: 'Batch id returned by tc_authoring_batch_begin.', required: true },
      fields: { type: 'object', description: 'The fields object from the [genui-action] save_batch_<batchId> submission.', required: true },
    },
    output: objectOutput({
        ok: { type: 'boolean', required: true },
        batchId: { type: 'string', required: true },
        recorded: { type: 'array', required: true, items: { type: 'object' } },
        summary: { type: 'string', required: true },
    }),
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
        const auto = autoApproveClean(review.phase, applied.items, { decidedKeys: Object.keys(decisions), note: effectiveNote, mode: reviewModeOf(review) });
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
  },
];
