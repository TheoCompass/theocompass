import {
  DENOMINATION_DEFAULT_SCOPE,
  approvedUnapplied,
  normalizeScope,
  parseTaskKey,
  summarize,
  taskKeyOf,
} from './checklist.js';
import { deleteBriefCache, readReview, writeReview } from './store.js';
import { missingTargets, planDenomination, planQuestionContent, planQuestionHidden, sourceRowsFromItems } from './apply.js';
import { createAdminClient, isLocalBaseUrl, resolveAdminConfig } from './admin-client.js';
import { preflightPlan } from './preflight.js';
import { runExportPipeline } from './pipeline.js';
import { isNewOptionId } from './mode.js';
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
async function finalizeApplied(cwd, review, itemKeys) {
  const appliedAt = new Date().toISOString();
  const keys = new Set(itemKeys);
  const items = review.items.map((item) => (keys.has(item.key) ? { ...item, appliedAt } : item));
  const { pending_sources: _pendingSources, ...rest } = review;
  await writeReview(cwd, { ...rest, mode: 'review', items });
  await deleteBriefCache(cwd, review.taskKey);
  return appliedAt;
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
  const pendingState = review.pending_sources;
  if (pendingState && Array.isArray(pendingState.items)) {
    const recordedKeys = Array.isArray(pendingState.applied) ? pendingState.applied : [];
    const recordedSet = new Set(recordedKeys);
    const pendingKeys = new Set(pending.map((item) => item.key));
    const changed =
      recordedSet.size !== pendingKeys.size ||
      [...pendingKeys].some((key) => !recordedSet.has(key)) ||
      pendingState.items.some((entry) => !pendingKeys.has(entry.itemKey));
    if (changed) {
      return refuse(
        [{ key: '', message: 'generated data was already written and its citations are pending; the approved items changed since then' }],
        'Nothing written — the generated data from the earlier apply is already saved and citations are still pending, but the approved items changed. Mark the same items Implement again to finish the pending citations, or inspect the record before doing anything else.',
      );
    }
    const byKey = new Map(review.items.map((item) => [item.key, item]));
    const items = pendingState.items
      .filter((entry) => byKey.has(entry.itemKey))
      .map((entry) => ({ ...byKey.get(entry.itemKey), target: entry.target }));
    const plan = await planSourceRequests(client, review, items);
    if (!plan.ok) {
      return refuse(
        [{ key: '', message: plan.error }],
        `Citations still pending — the generated data is already written, but its current citations could not be read: ${plan.error}. Re-run tc_authoring_apply to retry.`,
      );
    }
    const posts = sourceCount(plan.requests.filter((request) => request.method === 'POST'));
    const deletes = plan.requests.filter((request) => request.method === 'DELETE').length;
    if (dryRun) {
      return {
        ok: true,
        taskKey: review.taskKey,
        dryRun: true,
        applied: recordedKeys,
        appliedAt: null,
        errors: [],
        request: plan.requests.length === 0 ? null : plan.requests.map(dryRequest),
        response: null,
        summary:
          `Dry run: the generated data was already written; citations are still pending — would record ${posts} citation(s)` +
          (deletes > 0 ? ` and remove ${deletes} stale citation(s)` : '') + '.',
      };
    }
    const sent = await sendSourceRequests(client, plan.requests);
    if (sent.failure !== null) {
      const fail = sent.failure;
      const failed = plan.requests[sent.failedAt];
      const errors = fail.errors && fail.errors.length > 0 ? fail.errors : [{ key: '', message: fail.error ?? 'admin API rejected the citation' }];
      return {
        ok: false,
        taskKey: review.taskKey,
        dryRun: false,
        applied: [],
        appliedAt: null,
        errors,
        response: { ok: false, steps: sent.steps },
        summary:
          `Citations still pending — the generated data for ${review.phase} ${review.id} is already written, but the admin API rejected ${failed.method} ${failed.path} (HTTP ${fail.status}): ${fail.error ?? 'unknown error'}. Nothing new was marked applied; re-run tc_authoring_apply to retry the missing citations.`,
      };
    }
    const appliedAt = await finalizeApplied(cwd, review, recordedKeys);
    return {
      ok: true,
      taskKey: review.taskKey,
      dryRun: false,
      applied: recordedKeys,
      appliedAt,
      errors: [],
      response: { ok: true, steps: sent.steps },
      summary:
        `Citations recorded — the generated data for ${review.phase} ${review.id} was already written by the earlier apply; recorded ${posts} citation(s) from their sources` +
        (deletes > 0 ? ` and removed ${deletes} stale citation(s)` : '') +
        `. Marked ${recordedKeys.length} item(s) applied. Next: refresh exports with tc_authoring_export.`,
    };
  }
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
  const newOptionTarget = (item) => {
    const [head, optionId] = String(item.target).split(':');
    return head === 'option' && isNewOptionId(optionId);
  };
  const immediateSourceItems = pending.filter((item) => !newOptionTarget(item));
  const deferredSourceItems = pending.filter(newOptionTarget);
  const sourcePlan = await planSourceRequests(client, review, immediateSourceItems);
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
  let planError = null;
  try {
    if (review.phase === 'question-content') {
      plan = planQuestionContent(review.id, record, changeItems);
    } else if (review.phase === 'question-hidden') {
      plan = planQuestionHidden(review.id, record, changeItems);
    } else {
      plan = planDenomination(review.id, record, changeItems);
    }
  } catch (error) {
    planError = error;
  }
  if (planError !== null) throw planError;
  if (!plan.ok) {
    return refuse(plan.errors, `Nothing written — ${plan.errors.length} problem(s) in the approved items:\n- ` + plan.errors.map((e) => `${e.key ? e.key + ': ' : ''}${e.message}`).join('\n- '));
  }
  const preflight = preflightPlan({ phase: review.phase, record, plan, changeItems, allItems: review.items, scope });
  if (preflight.length > 0) {
    const errors = preflight.map((f) => ({ key: f.target, message: `[${f.rule}] ${f.message}` }));
    return refuse(errors, `Nothing written — ${errors.length} rule violation(s) in the approved items:\n- ` + preflight.map((f) => `[${f.rule}] ${f.target}: ${f.message}`).join('\n- '));
  }
  const dataRequests = plan.requests ?? [{ method: plan.method, path: plan.path, body: plan.body, applied: plan.applied }];
  const identityMap = new Map((plan.generatedOptionIds ?? []).map((placeholder) => [placeholder, placeholder]));
  const deferredRows = deferredSourceItems.length > 0
    ? sourceRowsFromItems(review.phase, review.id, deferredSourceItems, identityMap).length
    : 0;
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
          : '') +
        (deferredRows > 0
          ? ` Would record ${deferredRows} citation(s) on the newly generated options once the server assigns their ids.`
          : ''),
    };
  }
  const hasDeferred = deferredSourceItems.length > 0;
  const steps = [];
  let failure = null;
  let failedAt = -1;
  let failedRequest = null;
  let responseRecord = null;
  let pendingAfterData = null;
  const initialRequests = hasDeferred ? dataRequests : requests;
  for (let i = 0; i < initialRequests.length; i++) {
    const step = initialRequests[i];
    const sent = await client.request(step.method, step.path, step.body);
    steps.push({ method: step.method, path: step.path, ok: sent.ok === true, status: sent.status ?? null });
    if (!sent.ok) {
      failure = sent;
      failedAt = i;
      failedRequest = step;
      break;
    }
    if (Array.isArray(plan.generatedOptionIds) && Array.isArray(sent.body?.record?.options)) responseRecord = sent.body.record;
  }
  let deferredRequests = [];
  let citationFailure = false;
  if (failure === null && hasDeferred) {
    const originalIds = new Set((Array.isArray(record?.options) ? record.options : []).map((option) => option.id));
    const createdFrom = (source) =>
      (Array.isArray(source?.options) ? source.options : []).map((option) => option.id).filter((optionId) => !originalIds.has(optionId));
    let createdIds = createdFrom(responseRecord);
    if (createdIds.length < (plan.generatedOptionIds ?? []).length) {
      const reread = await client.request('GET', `/api/admin/questions/${encodeURIComponent(review.id)}`);
      if (reread.ok) createdIds = createdFrom(reread.body?.record);
    }
    const idMap = new Map();
    (plan.generatedOptionIds ?? []).forEach((placeholder, index) => {
      if (createdIds[index] !== undefined) idMap.set(placeholder, createdIds[index]);
    });
    const mapped = pending.map((item) => {
      const [head, optionId, field] = String(item.target).split(':');
      if (head !== 'option' || !isNewOptionId(optionId)) return item;
      const realId = idMap.get(optionId);
      return realId === undefined ? item : { ...item, target: `option:${realId}:${field}` };
    });
    const unresolved = mapped.filter((item) => {
      const [head, optionId] = String(item.target).split(':');
      return head === 'option' && isNewOptionId(optionId);
    });
    const writtenNote =
      `The generated data for ${review.phase} ${review.id} was written (${steps.filter((s) => s.ok).map((s) => `${s.method} ${s.path}`).join(', ')}), but`;
    if (unresolved.length > 0) {
      return {
        ok: false,
        taskKey: review.taskKey,
        dryRun: false,
        applied: [],
        appliedAt: null,
        errors: [{ key: '', message: 'the admin API did not expose ids for the generated options, so their citations could not be attached' }],
        response: { ok: false, steps },
        summary: `${writtenNote} the admin API did not expose ids for the generated options (${unresolved.map((i) => i.key).join(', ')}), so their citations could not be attached. Nothing is marked applied; inspect the saved record before retrying.`,
      };
    }
    pendingAfterData = { applied: plannedKeys, items: mapped.map((item) => ({ itemKey: item.key, target: item.target })) };
    try {
      await writeReview(cwd, { ...review, pending_sources: pendingAfterData });
    } catch (error) {
      return {
        ok: false,
        taskKey: review.taskKey,
        dryRun: false,
        applied: [],
        appliedAt: null,
        errors: [{ key: '', message: `generated data was written, but the pending citation state could not be saved: ${error?.message ?? error}` }],
        response: { ok: false, steps },
        summary: `${writtenNote} its pending citation state could not be saved (${error?.message ?? error}), so citations remain unrecorded. Nothing is marked applied; inspect the saved record before retrying.`,
      };
    }
    const sourcePlan = await planSourceRequests(client, review, mapped);
    if (!sourcePlan.ok) {
      return {
        ok: false,
        taskKey: review.taskKey,
        dryRun: false,
        applied: [],
        appliedAt: null,
        errors: [{ key: '', message: sourcePlan.error }],
        response: { ok: false, steps },
        summary: `${writtenNote} its citations could not be planned: ${sourcePlan.error}. Nothing is marked applied; re-run tc_authoring_apply to retry the missing citations.`,
      };
    }
    deferredRequests = sourcePlan.requests;
    for (const step of deferredRequests) {
      const sent = await client.request(step.method, step.path, step.body);
      steps.push({ method: step.method, path: step.path, ok: sent.ok === true, status: sent.status ?? null });
      if (!sent.ok) {
        failure = sent;
        failedAt = steps.length - 1;
        failedRequest = step;
        citationFailure = true;
        break;
      }
    }
  }
  const deferredCitationRows = sourceCount(deferredRequests.filter((r) => r.method === 'POST'));
  if (failure !== null) {
    const errors = failure.errors && failure.errors.length > 0 ? failure.errors : [{ key: '', message: failure.error ?? 'admin API rejected the request' }];
    if (citationFailure && pendingAfterData !== null) {
      const pendingKeysText = pendingAfterData.items.map((entry) => entry.itemKey).join(', ');
      return {
        ok: false,
        taskKey: review.taskKey,
        dryRun: false,
        applied: [],
        appliedAt: null,
        errors,
        response: { ok: false, steps },
        summary:
          `The generated data for ${review.phase} ${review.id} was written, but citations are still pending — the admin API rejected ${failedRequest.method} ${failedRequest.path} (HTTP ${failure.status}): ${failure.error ?? 'unknown error'}. Nothing is marked applied; re-run tc_authoring_apply to retry the missing citations (${pendingKeysText}).`,
      };
    }
    const accepted = steps.filter((s) => s.ok).map((s) => `${s.method} ${s.path}`).join(', ');
    const totalRequests = requests.length + deferredRequests.length;
    const summary =
      (failedAt === 0 && totalRequests === 1
        ? 'Nothing applied'
        : `Stopped at request ${failedAt + 1} of ${totalRequests}; ${accepted ? `accepted before the failure: ${accepted} — those writes may already be saved; retrying is safe (idempotent PATCH)` : 'nothing was written'}`) +
      ` — the admin API rejected ${failedRequest.method} ${failedRequest.path} (HTTP ${failure.status}): ${failure.error ?? 'unknown error'}`;
    return { ok: false, taskKey: review.taskKey, dryRun: false, applied: [], appliedAt: null, errors, response: { ok: false, steps }, summary };
  }
  const appliedAt = await finalizeApplied(cwd, review, plannedKeys);
  const totalCitations = hasDeferred ? deferredCitationRows : citationRows;
  const totalRemoved = hasDeferred ? deferredRequests.filter((r) => r.method === 'DELETE').length : removedRows;
  return {
    ok: true,
    taskKey: review.taskKey,
    dryRun: false,
    applied: plannedKeys,
    appliedAt,
    errors: [],
    response: { ok: true, steps },
    summary:
      `Applied ${plan.applied.length} approved change(s) to ${review.phase} ${review.id} through the admin API` +
      (keepKeys.length > 0 ? ` and kept ${keepKeys.length} item(s) as they are` : '') +
      `.` +
      (totalCitations > 0 ? ` ${totalCitations} citation(s) recorded from their sources.` : '') +
      (totalRemoved > 0 ? ` ${totalRemoved} stale citation(s) removed.` : '') +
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
