import { COMMENT_MAX, applyDecisions, normalizeItems, parseTaskKey } from './checklist.js';
import {
  GENERATION_BEGIN_DESC,
  GENERATION_DECIDE_DESC,
  GENERATION_SAVE_DESC,
  cachedBriefUsable,
  checklistMode,
  generationGaps,
  reviewModeOf,
} from './mode.js';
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
      'Start or resume the single-entity, single-stage TheoCompass authoring workflow (review existing data or generate missing data). The phase is one of ' +
      PHASE_NAMES.join(', ') +
      ' (always worked in that order, one question or denomination at a time). Creates the review file for exactly this phase + id ' +
      '(plus scope for denomination-data), ' +
      'or returns the existing review with its items and decisions intact (never resets a review). ' +
      'For denomination-data an explicit scope is REQUIRED — one slice at a time: "metadata" (7 profile fields), "quick" (30Q), "standard" (30Q, the questions standard adds beyond quick) or "deep" (65Q, the questions deep adds beyond standard). ' +
      'If the user has not named a scope, ask them; never default and never review all 125 questions at once. Aliases "standard-extra"/"deep-extra" are accepted; "all" is legacy read-only. ' +
      GENERATION_BEGIN_DESC +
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
        summary: `${created ? 'Created' : 'Resumed'} review ${review.taskKey}.\n${describeReview(review)}\nStage rules: ${review.ruleSection}\nMode: ${review.mode ?? 'derived by tc_authoring_context when it reads the record (review or generate)'}.`,
      };
    },
  },
  {
    name: 'tc_authoring_checklist_save',
    description:
      'Save the checklist of one authoring review. Pass exactly one mode: PREFERRED sparse `proposals` (targets you change or that carry evidence; requires the cached brief from tc_authoring_context) or full `items` (replaces the complete in-scope checklist). ' +
      'Omitted targets in sparse mode auto-keep; a proposal without `value` keeps the current value and can attach citations. Changes need a rationale (≤50 words); every item needs an integer score 0-10 where 7-10 (or a hard rule error) becomes a review card, and lower scores stay listed and auto-approve unless the overall note says otherwise. ' +
      'For question-hidden, submit exactly 12 items, one per axis, each pairing the hidden weight with every option\'s scoring (see docs/DATA_AUTHORING_RULES.md §2.2-2.4). ' +
      'For denomination answers, cite answer_text/option_ids items with http(s) URLs or inferred titles; every answered or silence row needs a citable source, and certainty/tolerance take no citations. ' +
      GENERATION_SAVE_DESC +
      'The user decides Implement/Not implement via tc_authoring_checklist_decide; re-saving preserves unchanged decisions and comments. ' +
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
      let modeBrief = null;
      const cached = await readBriefCache(cwd, existing.taskKey);
      const cachedUsable = cachedBriefUsable(cached, existing, BRIEF_DIGEST_VERSION, ITEM_SCHEMA_TEXT);
      if (hasProposals) {
        if (!cachedUsable) {
          throw new Error(
            'Checklist not saved: sparse proposals need the current cached brief for this review. Call tc_authoring_context first (same phase, id and scope), then re-send the proposals.',
          );
        }
        const materialized = materializeSparseItems(cached, args.proposals);
        if (!materialized.ok) throw new Error(`Checklist not saved:\n- ${materialized.errors.join('\n- ')}`);
        rawItems = materialized.items;
        sparseCount = materialized.proposed;
        modeBrief = cached;
      } else if (cachedUsable) {
        modeBrief = cached;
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
      const { effectiveMode, generationPhase } = checklistMode(existing.phase, normalized.items, modeBrief, existing.mode);
      if (generationPhase && effectiveMode === 'generate') {
        const gaps = generationGaps(existing.phase, normalized.items);
        if (gaps.length > 0) {
          throw new Error(`Checklist not saved — generation is incomplete:\n- ` + gaps.join('\n- '));
        }
      }
      const modeFields = modeBrief
        ? {
            mode: effectiveMode,
            ...(Array.isArray(modeBrief.blockedQuestions) && modeBrief.blockedQuestions.length > 0
              ? { blocked_questions: modeBrief.blockedQuestions }
              : {}),
          }
        : effectiveMode === 'generate'
          ? { mode: 'generate' }
          : {};
      const review = await writeReview(cwd, { ...existing, ...modeFields, items });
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
      'then report the counts and apply once the user has decided. ' +
      'Exception-based review: after decisions are applied, pending deterministic-clean items that were not explicitly decided in this call and are not carded (score >= 7, or targeted by a deterministic rule error) are automatically recorded as implement (auto: true) — unless the resulting overall note is non-empty, in which case listed items stay pending so the note can be handled. ' +
      GENERATION_DECIDE_DESC,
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
      const auto = autoApproveClean(review.phase, result.items, { decidedKeys: Object.keys(args.decisions ?? {}), note, mode: reviewModeOf(review) });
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
