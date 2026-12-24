import {
  DENOMINATION_DEFAULT_SCOPE,
  approvedUnapplied,
  normalizeScope,
  parseTaskKey,
  summarize,
  taskKeyOf,
} from './checklist.js';
import { readReview, writeReview } from './store.js';
import { missingTargets, planDenomination, planQuestionContent, planQuestionHidden, sourceRowsFromItems } from './apply.js';
import { createAdminClient, isLocalBaseUrl, resolveAdminConfig } from './admin-client.js';
import { preflightPlan } from './preflight.js';
import { runExportPipeline } from './pipeline.js';
function sourceIdentity(row) {
  const inferred =
    row?.is_inferred === true || row?.is_inferred === 1 || row?.is_inferred === '1' ? 1 : 0;
  return [
    row?.table_name ?? '',
    row?.row_id ?? '',
    row?.field_name ?? '',
    String(row?.citation_text ?? '').trim(),
    String(row?.url ?? '').trim(),
    inferred,
    String(row?.source_strength ?? (inferred === 1 ? 'inferred' : 'secondary')),
  ].join('\u0000');
}
export async function planSourceRequests(client, review, items) {
  const rows = sourceRowsFromItems(review.phase, review.id, items);
  if (rows.length === 0) return { ok: true, requests: [] };
  const stored = new Set();
  const storedByKey = new Map();
  const storedByPair = new Map();
  const desiredByPair = new Map();
  for (const row of rows) {
    const pair = `${row.table_name}\u0000${row.row_id}`;
    if (!desiredByPair.has(pair)) desiredByPair.set(pair, new Set());
    desiredByPair.get(pair).add(sourceIdentity(row));
  }
  for (const pair of desiredByPair.keys()) {
    const [table, rowId] = pair.split('\u0000');
    const got = await client.request(
      'GET',
      `/api/admin/source-refs?table=${encodeURIComponent(table)}&row=${encodeURIComponent(rowId)}`,
    );
    if (!got.ok) {
      return {
        ok: false,
        error: `Could not read stored citations for ${table} ${rowId}: ${got.error ?? 'unknown error'}`,
      };
    }
    const refs = Array.isArray(got.body?.refs) ? got.body.refs : [];
    storedByPair.set(pair, refs);
    for (const ref of refs) {
      const identity = sourceIdentity(ref);
      stored.add(identity);
      storedByKey.set(identity, ref);
    }
  }
  const pendingRows = rows.filter((row) => {
    const identity = sourceIdentity(row);
    if (!stored.has(identity)) return true;
    const wanted = String(row.description ?? '');
    if (wanted === '') return false;
    return wanted !== String(storedByKey.get(identity)?.description ?? '');
  });
  const requests = [];
  if (pendingRows.length > 0) {
    requests.push({ method: 'POST', path: '/api/admin/source-refs/bulk', body: { refs: pendingRows } });
  }
  for (const [pair, refs] of storedByPair) {
    const desired = desiredByPair.get(pair) ?? new Set();
    for (const ref of refs) {
      if (desired.has(sourceIdentity(ref)) || ref.id == null) continue;
      requests.push({ method: 'DELETE', path: `/api/admin/source-refs/${encodeURIComponent(ref.id)}` });
    }
  }
  return { ok: true, requests };
}
function sourceCount(requests) {
  return requests.reduce((sum, request) => sum + (Array.isArray(request.body?.refs) ? request.body.refs.length : 1), 0);
}
function dryRequest(request) {
  return { method: request.method, path: request.path, body: request.body };
}
async function sendSourceRequests(client, requests) {
  const steps = [];
  for (let i = 0; i < requests.length; i++) {
    const step = requests[i];
    const sent = await client.request(step.method, step.path, step.body);
    steps.push({ method: step.method, path: step.path, ok: sent.ok === true, status: sent.status ?? null });
    if (!sent.ok) return { steps, failure: sent, failedAt: i };
  }
  return { steps, failure: null, failedAt: -1 };
}
function sourceFailure(result, requests, review) {
  const { steps, failure, failedAt } = result;
  const errors =
    failure.errors && failure.errors.length > 0
      ? failure.errors
      : [{ key: '', message: failure.error ?? 'admin API rejected the citation' }];
  return {
    ok: false,
    taskKey: review.taskKey,
    dryRun: false,
    applied: [],
    appliedAt: null,
    errors,
    request: null,
    response: { ok: false, steps },
    summary:
      (failedAt === 0
        ? 'No citation was stored'
        : `Citation write stopped at request ${failedAt + 1} of ${requests.length} — earlier citations may be stored; retrying is safe because stored citations are skipped`) +
      ` — the admin API rejected ${requests[failedAt].method} ${requests[failedAt].path} (HTTP ${failure.status}): ${failure.error ?? 'unknown error'}`,
  };
}
export async function requireReview(cwd, taskKey) {
  const parsed = parseTaskKey(taskKey);
  if (!parsed.ok) throw new Error(parsed.error);
  const canonicalKey = taskKeyOf(parsed.phase, parsed.id, parsed.scope);
  const review = await readReview(cwd, canonicalKey);
  if (review === null) {
    throw new Error(`No review exists for "${canonicalKey}" yet. Call tc_authoring_begin first.`);
  }
  return review;
}
export async function applyReview(cwd, taskKey, options = {}) {
  const { dryRun = false, pluginConfig = {}, env = process.env } = options;
  const review = await requireReview(cwd, taskKey);
  const pending = approvedUnapplied(review.items);
  if (pending.length === 0) {
    throw new Error(
      `No approved, unapplied items on ${review.taskKey}. Items marked implement: ${summarize(review.items).implement}; ` +
        'ask the user to mark items first (tc_authoring_checklist_decide).',
    );
  }
  const keepItems = pending.filter((item) => item.kind === 'keep');
  const changeItems = pending.filter((item) => item.kind !== 'keep');
  const keepKeys = keepItems.map((item) => item.key);
  const refuse = (errors, summary) => ({ ok: false, taskKey: review.taskKey, dryRun, applied: [], appliedAt: null, errors, request: null, response: null, summary });
  const admin = resolveAdminConfig(pluginConfig, env);
  if (!admin.hasAdminCode) {
    throw new Error(
      'THEOCOMPASS_ADMIN_CODE is not set in the workspace environment, so nothing could be written. ' +
        'Ask the user to export THEOCOMPASS_ADMIN_CODE before applying, or set baseUrl / THEOCOMPASS_API_BASE if the API is not at ' +
        `${admin.baseUrl}.`,
    );
  }
  const client = createAdminClient({ baseUrl: admin.baseUrl, adminCode: admin.adminCode });
  let record;
  if (review.phase === 'question-content' || review.phase === 'question-hidden') {
    const got = await client.request('GET', `/api/admin/questions/${encodeURIComponent(review.id)}`);
    if (!got.ok) throw new Error(`Could not read question ${review.id}: ${got.error ?? 'unknown error'}`);
    record = got.body.record;
  } else {
    const got = await client.request('GET', `/api/admin/denominations/${encodeURIComponent(review.id)}`);
    if (!got.ok) throw new Error(`Could not read denomination ${review.id}: ${got.error ?? 'unknown error'}`);
    record = got.body.data;
  }
  const scopeCheck = normalizeScope(review.scope);
  const scope = scopeCheck.ok ? scopeCheck.scope : DENOMINATION_DEFAULT_SCOPE;
  const omitted = missingTargets(review.phase, record, review.items, scope);
  if (omitted.length > 0) {
    const errors = omitted.map((target) => ({ key: '', message: `checklist omits ${target}; list every piece of data in scope before applying.` }));
    return refuse(errors, `Nothing written — the checklist omits ${omitted.length} target(s): ${omitted.join(', ')}`);
  }
  const sourcePlan = await planSourceRequests(client, review, pending);
  if (!sourcePlan.ok) {
    return refuse([{ key: '', message: sourcePlan.error }], `Nothing written — ${sourcePlan.error}`);
  }
  const sourceRequests = sourcePlan.requests;
  const citationRows = sourceCount(sourceRequests.filter((r) => r.method === 'POST'));
  const removedRows = sourceRequests.filter((r) => r.method === 'DELETE').length;
  const citationsNote = (recorded, removed) =>
    (recorded > 0 ? ` ${recorded} citation(s) recorded from their sources.` : '') +
    (removed > 0 ? ` ${removed} stale citation(s) removed.` : '');
  if (changeItems.length === 0) {
    if (dryRun) {
      return {
        ok: true,
        taskKey: review.taskKey,
        dryRun: true,
        applied: keepKeys,
        appliedAt: null,
        errors: [],
        request: sourceRequests.length === 0 ? null : sourceRequests.map(dryRequest),
        response: null,
        summary:
          `Dry run: ${keepKeys.length} approved item(s) are "keep" — ` +
          (sourceRequests.length === 0
            ? 'nothing would be written.'
            : `would record ${citationRows} citation(s) and remove ${removedRows} stale citation(s).`),
      };
    }
    const sent = await sendSourceRequests(client, sourceRequests);
    if (sent.failure !== null) return sourceFailure(sent, sourceRequests, review);
    const keptAt = new Date().toISOString();
    const keptKeys = new Set(keepKeys);
    const keptItems = review.items.map((item) => (keptKeys.has(item.key) ? { ...item, appliedAt: keptAt } : item));
    await writeReview(cwd, { ...review, items: keptItems });
    return {
      ok: true,
      taskKey: review.taskKey,
      dryRun: false,
      applied: keepKeys,
      appliedAt: keptAt,
      errors: [],
      request: null,
      response: { ok: true, steps: sent.steps },
      summary:
        `Kept ${keepKeys.length} approved item(s) as they are — nothing written.` + citationsNote(citationRows, removedRows),
    };
  }
  let plan;
  if (review.phase === 'question-content') {
    plan = planQuestionContent(review.id, record, changeItems);
  } else if (review.phase === 'question-hidden') {
    plan = planQuestionHidden(review.id, record, changeItems);
  } else {
    plan = planDenomination(review.id, record, changeItems);
  }
  if (!plan.ok) {
    return refuse(plan.errors, `Nothing written — ${plan.errors.length} problem(s) in the approved items:\n- ` + plan.errors.map((e) => `${e.key ? e.key + ': ' : ''}${e.message}`).join('\n- '));
  }
  const preflight = preflightPlan({ phase: review.phase, record, plan, changeItems, allItems: review.items, scope });
  if (preflight.length > 0) {
    const errors = preflight.map((f) => ({ key: f.target, message: `[${f.rule}] ${f.message}` }));
    return refuse(errors, `Nothing written — ${errors.length} rule violation(s) in the approved items:\n- ` + preflight.map((f) => `[${f.rule}] ${f.target}: ${f.message}`).join('\n- '));
  }
  const dataRequests = plan.requests ?? [{ method: plan.method, path: plan.path, body: plan.body, applied: plan.applied }];
  const requests = [...dataRequests, ...sourceRequests];
  const request =
    requests.length === 1
      ? { method: requests[0].method, path: requests[0].path, body: requests[0].body }
      : requests.map((step) => ({ method: step.method, path: step.path, body: step.body }));
  const plannedKeys = [...plan.applied.map((item) => item.key), ...keepKeys];
  if (dryRun) {
    return {
      ok: true,
      taskKey: review.taskKey,
      dryRun: true,
      applied: plannedKeys,
      appliedAt: null,
      errors: [],
      request,
      response: null,
      summary:
        `Dry run: would send ${requests.length === 1 ? `${requests[0].method} ${requests[0].path}` : requests.map((s) => `${s.method} ${s.path}`).join(' then ')}` +
        ` with ${plan.applied.length} approved change(s) and keep ${keepKeys.length} as is.` +
        (citationRows > 0 || removedRows > 0
          ? ` Would record ${citationRows} citation(s) and remove ${removedRows} stale citation(s).`
          : ''),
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
      (failedAt === 0 && requests.length === 1
        ? 'Nothing applied'
        : `Stopped at request ${failedAt + 1} of ${requests.length}; ${accepted ? `accepted before the failure: ${accepted} — those writes may already be saved; retrying is safe (idempotent PATCH)` : 'nothing was written'}`) +
      ` — the admin API rejected ${requests[failedAt].method} ${requests[failedAt].path} (HTTP ${failure.status}): ${failure.error ?? 'unknown error'}`;
    return { ok: false, taskKey: review.taskKey, dryRun: false, applied: [], appliedAt: null, errors, response: { ok: false, steps }, summary };
  }
  const appliedAt = new Date().toISOString();
  const keys = new Set(plannedKeys);
  const items = review.items.map((item) => (keys.has(item.key) ? { ...item, appliedAt } : item));
  await writeReview(cwd, { ...review, items });
  return {
    ok: true,
    taskKey: review.taskKey,
    dryRun: false,
    applied: [...keys],
    appliedAt,
    errors: [],
    response: { ok: true, steps },
    summary:
      `Applied ${plan.applied.length} approved change(s) to ${review.phase} ${review.id} through the admin API` +
      (keepKeys.length > 0 ? ` and kept ${keepKeys.length} item(s) as they are` : '') +
      `.` +
      (citationRows > 0 ? ` ${citationRows} citation(s) recorded from their sources.` : '') +
      (removedRows > 0 ? ` ${removedRows} stale citation(s) removed.` : '') +
      ` Next: refresh exports with tc_authoring_export.`,
  };
}
export async function applyReviewsAndRefresh(cwd, taskKeys, options = {}) {
  const { dryRun = false, refreshExports = true, pluginConfig = {}, env = process.env, pipeline = runExportPipeline } = options;
  const results = [];
  let wrote = false;
  for (const taskKey of taskKeys) {
    let entry;
    try {
      const result = await applyReview(cwd, taskKey, { dryRun, pluginConfig, env });
      entry = result;
      if (result.ok && result.appliedAt !== null) wrote = true;
    } catch (error) {
      entry = {
        ok: false,
        taskKey: String(taskKey),
        dryRun,
        applied: [],
        appliedAt: null,
        errors: [{ key: '', message: error instanceof Error ? error.message : String(error) }],
        response: null,
        summary: `Not applied: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
    results.push(entry);
  }
  let exports = null;
  if (refreshExports && !dryRun && wrote) {
    const admin = resolveAdminConfig(pluginConfig, env);
    const local = isLocalBaseUrl(admin.baseUrl);
    exports = await pipeline(cwd, { local, env });
  }
  const ok = results.every((r) => r.ok) && (exports === null || exports.ok === true);
  const lines = results.map((r) => {
    if (r.ok) {
      if (r.dryRun) return `- ${r.taskKey}: dry run ok (${r.applied.length} approved item(s) in plan)`;
      if (r.appliedAt === null) return `- ${r.taskKey}: ok (nothing written)`;
      return `- ${r.taskKey}: applied ${r.applied.length} item(s)`;
    }
    const first = r.errors?.[0];
    return `- ${r.taskKey}: NOT applied${first ? ` — ${first.message}` : ''}`;
  });
  if (exports !== null) lines.push(exports.summary);
  const summary = `Applied batch: ${results.filter((r) => r.ok).length}/${results.length} ok${dryRun ? ' (dry run — nothing written or exported)' : ''}.\n${lines.join('\n')}`;
  return { ok, dryRun, results, exports, summary };
}
