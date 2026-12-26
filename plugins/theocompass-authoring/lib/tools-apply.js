import { createAdminClient, isLocalBaseUrl, resolveAdminConfig } from './admin-client.js';
import { beginReview, bindReviewMode, readBriefCache, writeBriefCache } from './store.js';
import { deriveMode } from './mode.js';
import { applyReview, applyReviewsAndRefresh } from './execute.js';
import { BRIEF_DIGEST_VERSION, ITEM_SCHEMA_TEXT, buildBrief } from './brief.js';
import { runExportPipeline } from './pipeline.js';
import { PHASE_NAMES, objectOutput, parseReviewArgs, requireBatch, workspaceOf } from './tool-support.js';
async function fetchDenominationRoster(client) {
  const roster = [];
  let offset = 0;
  for (let page = 0; page < 20; page++) {
    const got = await client.request('GET', `/api/admin/denominations?filter=all&limit=250&offset=${offset}`);
    if (!got.ok) {
      throw new Error(`Could not read the 230-denomination roster needed to check answer coverage: ${got.error ?? 'unknown error'}`);
    }
    const rows = Array.isArray(got.body?.data) ? got.body.data : [];
    for (const row of rows) roster.push({ id: row.id, name: row.name ?? '', family: row.family ?? '' });
    const total = Number(got.body?.total ?? 0);
    offset += rows.length;
    if (rows.length === 0 || offset >= total) break;
  }
  return roster;
}
export function applyTools(pluginConfig) {
  return [
  {
    name: 'tc_authoring_apply',
    description:
      'Write the items the user marked "implement" (and not yet applied) to the TheoCompass admin API and mark them applied. ' +
      'Only approved items are sent; "pending" and "not_implement" items are never written. Supports question-content, question-hidden and denomination-data targets. ' +
      'For denomination-data the checklist must cover the review scope (profile only, quick, standard-extra, deep-extra, or all); applying refuses while any target in scope is missing. ' +
      'Generation works the same way: question-content generation sends the approved options with empty ids (the server assigns the real ids) and maps citations for option:new1..newN placeholders onto the created options; question-hidden generation writes the approved axis scoring and hidden weights; denomination-data generation writes the new answer rows. ' +
      'Needs the admin API base (plugin config baseUrl, THEOCOMPASS_API_BASE, or default local http://127.0.0.1:8787) and, for a deployed API, ' +
      'THEOCOMPASS_ADMIN_CODE in the workspace environment; loopback URLs fall back to the local wrangler dev code when the variable is unset. ' +
      'Set dryRun true to build the request body without sending it. This tool does not refresh exports: after a successful single apply call ' +
      'tc_authoring_export (or apply several reviews with tc_authoring_apply_batch, which runs the existing export pipeline once).',
    parameters: {
      taskKey: { type: 'string', description: 'Task key whose approved items to apply.', required: true },
      dryRun: { type: 'boolean', description: 'When true, build and return the request body but send nothing.' },
    },
    output: objectOutput({
        ok: { type: 'boolean', required: true },
        taskKey: { type: 'string', required: true },
        dryRun: { type: 'boolean', required: true },
        applied: { type: 'array', required: true, items: { type: 'string' } },
        appliedAt: { type: 'string', required: true },
        errors: { type: 'array', required: true, items: { type: 'object' } },
        request: {},
        response: {},
        summary: { type: 'string', required: true },
    }),
    timeoutMs: 120_000,
    isConcurrencySafe: false,
    async execute(args, exec) {
      const cwd = workspaceOf(exec);
      return applyReview(cwd, args.taskKey, { dryRun: args.dryRun === true, pluginConfig });
    },
  },
  {
    name: 'tc_authoring_context',
    description:
      'One-call authoring brief for one entity (question-content, question-hidden or denomination-data): creates or resumes its review, ' +
      'derives the mode from the stored record — review when the data exists, generate when it does not (question-content: no options yet; question-hidden: no hidden-dimension scoring yet; denomination-data: per question without an answer row, reported as generate or mixed) — ' +
      'then returns the in-scope current values, the exact target list to cover, the checklist item contract and a digest of the deterministic authoring rules — ' +
      'everything needed to draft the checklist, without reading the rules document or querying the admin API by shell. ' +
      'For question-content generation the brief also loads the 230-denomination roster into record.denominations and the digest states the coverage rule (avoid underfitting and overfitting; every denomination needs a matching option). ' +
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
    output: objectOutput({
        ok: { type: 'boolean', required: true },
        taskKey: { type: 'string', required: true },
        created: { type: 'boolean', required: true },
        phase: { type: 'string', required: true },
        title: { type: 'string', required: true },
        scope: { type: 'string', required: true },
        mode: { type: 'string', required: true },
        blocked_questions: { type: 'array', items: { type: 'string' } },
        rules: { type: 'object', required: true },
        digest: { type: 'array', required: true, items: { type: 'string' } },
        record: { type: 'object', required: true },
        targets: { type: 'array', required: true, items: { type: 'string' } },
        schema: { type: 'string', required: true },
        cached: { type: 'boolean', required: true },
        summary: { type: 'string', required: true },
    }),
    timeoutMs: 60_000,
    isConcurrencySafe: true,
    async execute(args, exec) {
      const { id, scope } = parseReviewArgs(args);
      const cwd = workspaceOf(exec);
      const { review, created } = await beginReview(cwd, args.phase, id, scope);
      const key = review.taskKey;
      const cached = await readBriefCache(cwd, key);
      const cacheValid =
        cached !== null &&
        args.refresh !== true &&
        cached.digestVersion === BRIEF_DIGEST_VERSION &&
        cached.schema === ITEM_SCHEMA_TEXT &&
        cached.scope === (scope ?? 'all') &&
        cached.phase === args.phase &&
        (cached.mode === 'review' || cached.mode === 'generate' || cached.mode === 'mixed');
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
        const derived = deriveMode(args.phase, record, scope ?? 'all');
        if (!derived.ok) throw new Error(`Cannot author ${args.phase} ${id}: ${derived.error}`);
        let denominations = null;
        if (args.phase === 'question-content' && derived.mode === 'generate') {
          denominations = await fetchDenominationRoster(client);
        }
        const built = buildBrief({ phase: args.phase, id, scope, record, mode: derived.mode, denominations });
        brief = await writeBriefCache(cwd, key, {
          ...built,
          digestVersion: BRIEF_DIGEST_VERSION,
          schema: ITEM_SCHEMA_TEXT,
          scope: built.scope,
        });
      }
      await bindReviewMode(cwd, key, {
        mode: brief.mode,
        blockedQuestions: Array.isArray(brief.blockedQuestions) ? brief.blockedQuestions : [],
      });
      const blocked = Array.isArray(brief.blockedQuestions) ? brief.blockedQuestions : [];
      const blockedOnly =
        args.phase === 'denomination-data' &&
        brief.mode !== 'review' &&
        (brief.generateQuestionCount ?? 0) === 0 &&
        blocked.length > 0;
      const modeLine =
        brief.mode === 'generate'
          ? blockedOnly
            ? 'Mode: GENERATE (blocked) — nothing in this slice can be generated yet: every unanswered question in scope has fewer than 2 answer options (listed below). Generate and apply question-content and question-hidden for them first.'
            : `Mode: GENERATE — this ${args.phase === 'denomination-data' ? 'denomination slice' : 'entity'} has no stored data in scope yet; create every piece.` +
              (args.phase === 'denomination-data'
                ? ' Listed deterministic-clean items auto-approve as Implement when submitted (unless carded or an overall note is added).'
                : ' Nothing is auto-approved: every generated item stays pending until you mark it Implement.')
          : brief.mode === 'mixed'
            ? `Mode: MIXED — ${brief.reviewQuestionCount} answered question(s) are reviewed and ${brief.generateQuestionCount} unanswered question(s) are generated in this slice` +
              (blockedOnly ? '; every remaining unanswered question is blocked on fewer than 2 answer options (listed below), so only the answered questions are authored now' : '') +
              '; deterministic-clean listed items follow the usual review auto-approval rule unless an overall note is added.'
            : 'Mode: REVIEW — the stored data already exists; review it item by item.';
      const generationLine =
        args.phase === 'question-content' && brief.mode === 'generate'
          ? 'Generated options: address them as option:new1..newN:<answer_text|description|theological_label> with consecutive ids new1..newN (at least 2 complete options), each a proposal with value, rationale and sources; the server assigns the real option ids on apply.'
          : '';
      const summary = [
        `${created ? 'Created' : 'Resumed'} review ${key} — ${brief.title}${fromCache ? ' (cached brief)' : ''}.`,
        modeLine,
        ...(blocked.length > 0
          ? [`Not answerable yet (fewer than 2 answer options; generate question-content and question-hidden first): ${blocked.join(', ')}`]
          : []),
        ...brief.digest.map((line) => `- ${line}`),
        `Targets (${brief.targets.length}) — cover each exactly once: ${brief.targets.join(', ')}`,
        ...(generationLine ? [generationLine] : []),
        ITEM_SCHEMA_TEXT,
      ].join('\n');
      return {
        ok: true,
        created,
        taskKey: key,
        phase: brief.phase,
        title: brief.title,
        scope: brief.scope,
        mode: brief.mode,
        ...(blocked.length > 0 ? { blocked_questions: blocked } : {}),
        rules: brief.rules,
        digest: brief.digest,
        record: brief.record,
        targets: brief.targets,
        schema: ITEM_SCHEMA_TEXT,
        cached: fromCache,
        summary,
      };
    },
  },
  {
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
    output: objectOutput({
        ok: { type: 'boolean', required: true },
        dryRun: { type: 'boolean', required: true },
        results: { type: 'array', required: true, items: { type: 'object' } },
        exports: {},
        summary: { type: 'string', required: true },
    }),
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
  },
  {
    name: 'tc_authoring_export',
    description:
      'Refresh the repository exports after approved data changes in one command: scripts/export_masters.py (D1 -> data/ masters, validated), ' +
      'scripts/build_precomputed.js (-> precomputed/denomination_profiles.json) and scripts/generate_sql_seed.py (-> theocompass-api/seed.sql), serially, stopping at the first failure. ' +
      'Uses --local for the masters export when the admin API base is loopback, the remote D1 otherwise. Never deploys or syncs remote D1/KV.',
    parameters: {},
    output: objectOutput({
        ok: { type: 'boolean', required: true },
        local: { type: 'boolean', required: true },
        skipped: { type: 'boolean' },
        reason: { type: 'string' },
        steps: { type: 'array', required: true, items: { type: 'object' } },
        changed: { type: 'array', required: true, items: { type: 'string' } },
        summary: { type: 'string', required: true },
    }),
    timeoutMs: 900_000,
    isConcurrencySafe: false,
    async execute(_args, exec) {
      const cwd = workspaceOf(exec);
      const admin = resolveAdminConfig(pluginConfig, process.env);
      return runExportPipeline(cwd, { local: isLocalBaseUrl(admin.baseUrl), env: process.env });
    },
  },
  ];
}
