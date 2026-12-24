import { COMMENT_MAX, applyDecisions, normalizeItems, parseTaskKey } from './checklist.js';
import { beginReview, readBriefCache, writeReview } from './store.js';
import { requireReview } from './execute.js';
import { BRIEF_DIGEST_VERSION, ITEM_SCHEMA_TEXT } from './brief.js';
import { materializeSparseItems } from './sparse.js';
import { checkAuthoringItems } from '../../../shared/rules/authoring.js';
import { autoApproveClean } from './render.js';
import { PHASE_NAMES, REVIEW_SCHEMA, TARGET_GRAMMAR, describeReview, objectOutput, parseReviewArgs, workspaceOf } from './tool-support.js';
export const reviewTools = [
  {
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
    output: objectOutput({
        ok: { type: 'boolean', required: true },
        created: { type: 'boolean', required: true },
        taskKey: { type: 'string', required: true },
        phase: { type: 'string', required: true },
        entity: { type: 'string', required: true },
        id: { type: 'string', required: true },
        scope: { type: 'string' },
        review: { ...REVIEW_SCHEMA, required: true },
        summary: { type: 'string', required: true },
    }),
    isConcurrencySafe: false,
    async execute(args, exec) {
      const { id, scope } = parseReviewArgs(args);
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
  },
  {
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
    output: objectOutput({
        ok: { type: 'boolean', required: true },
        taskKey: { type: 'string', required: true },
        warnings: { type: 'array', required: true, items: { type: 'object' } },
        summary: { type: 'string', required: true },
    }),
    isConcurrencySafe: false,
    async execute(args, exec) {
      const cwd = workspaceOf(exec);
      const parsed = parseTaskKey(args.taskKey);
      if (!parsed.ok) throw new Error(parsed.error);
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
      const findings = checkAuthoringItems(existing.phase, normalized.items);
      const errors = findings.filter((f) => f.severity === 'error');
      const warnings = findings.filter((f) => f.severity !== 'error');
      if (errors.length > 0) {
        throw new Error(
          `Checklist not saved — ${errors.length} rule violation(s):\n- ` +
            errors.map((f) => `[${f.rule}] ${f.target}: ${f.message}`).join('\n- '),
        );
      }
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
  },
  {
    name: 'tc_authoring_checklist_get',
    description: 'Read the current checklist of one authoring review (items, proposed values, rationales, sources, score (0-10 review attention), decisions, appliedAt).',
    parameters: {
      taskKey: { type: 'string', description: 'Task key, e.g. "question-hidden:GOD_01".', required: true },
    },
    output: objectOutput({
        ok: { type: 'boolean', required: true },
        taskKey: { type: 'string', required: true },
        review: { ...REVIEW_SCHEMA, required: true },
        summary: { type: 'string', required: true },
    }),
    isConcurrencySafe: true,
    async execute(args, exec) {
      const cwd = workspaceOf(exec);
      const review = await requireReview(cwd, args.taskKey);
      return { ok: true, taskKey: review.taskKey, review, summary: describeReview(review) };
    },
  },
  {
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
    output: objectOutput({
        ok: { type: 'boolean', required: true },
        taskKey: { type: 'string', required: true },
        review: { ...REVIEW_SCHEMA, required: true },
        summary: { type: 'string', required: true },
    }),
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
  },
];
