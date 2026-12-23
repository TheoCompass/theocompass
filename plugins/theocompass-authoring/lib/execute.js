/**
 * Serial apply runner used by tc_authoring_apply and tc_authoring_apply_batch,
 * plus the one-command export refresh after approved writes.
 *
 * Extracted from the tool so a batch can apply entities back-to-back without
 * round-tripping the full review object through the chat after every entity.
 *
 * @module theocompass-authoring/execute
 */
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

/**
 * One identity for a source_refs row, as stored (is_inferred 0/1) or planned (0/1).
 * The short description is deliberately not part of identity: it is a note
 * about the citation, not a second citation. A changed note is sent as its
 * own bulk request that updates the stored row in place.
 */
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

/**
 * Citations carried by approved items, minus those the admin API already
 * stores, plus deletion of stored rows for the same answer that the approved
 * items no longer carry. Replacing provenance is therefore idempotent: a
 * retry after a partial failure re-reads what is stored and only sends what
 * is still missing or still stale.
 *
 * @returns {Promise<{ok: true, requests: Array<{method: 'POST'|'DELETE', path: string, body?: object}>} | {ok: false, error: string}>}
 */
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
  // One bulk write per review: the admin API validates every row on its own,
  // reports the rejected ones and skips citations that are already stored.
  if (pendingRows.length > 0) {
    requests.push({ method: 'POST', path: '/api/admin/source-refs/bulk', body: { refs: pendingRows } });
  }
  // A sourced answer must not keep the old inferred note alongside its real
  // source: delete stored rows for the same answer that the approved items
  // no longer carry. Deletes run after the POSTs so a failed write never
  // removes provenance before the replacement is stored.
  for (const [pair, refs] of storedByPair) {
    const desired = desiredByPair.get(pair) ?? new Set();
    for (const ref of refs) {
      if (desired.has(sourceIdentity(ref)) || ref.id == null) continue;
      requests.push({ method: 'DELETE', path: `/api/admin/source-refs/${encodeURIComponent(ref.id)}` });
    }
  }
  return { ok: true, requests };
}

/** Number of citation rows a planned source request carries. */
function sourceCount(requests) {
  return requests.reduce((sum, request) => sum + (Array.isArray(request.body?.refs) ? request.body.refs.length : 1), 0);
}

/** Shape a planned request the way dry runs report it. */
function dryRequest(request) {
  return { method: request.method, path: request.path, body: request.body };
}

/** Send a list of citation POSTs, returning the recorded steps and any failure. */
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

/** Failure summary for a citation write that the admin API rejected. */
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

/**
 * Load a review or fail with a clear message.
 * @param {string} cwd Workspace root.
 * @param {unknown} taskKey Task key.
 * @returns {Promise<object>}
 */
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

/**
 * Apply one review's approved, unapplied items. Never throws for rule/omission
 * refusals — those come back as `{ok:false, errors, summary}` so a batch can
 * keep going. Throws only for environment problems (missing review, missing
 * admin code, unreadable admin record).
 *
 * Result: {ok, taskKey, dryRun, applied, appliedAt, errors, request?, response, summary}
 * — no full `review`; a successful write returns the changed keys + timestamp.
 *
 * @param {string} cwd
 * @param {string} taskKey
 * @param {{dryRun?: boolean, pluginConfig?: any, env?: NodeJS.ProcessEnv}} [options]
 */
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
  // "keep" items approved by the user change nothing in the database: they
  // only record that the current value stays as it is.
  const keepItems = pending.filter((item) => item.kind === 'keep');
  const changeItems = pending.filter((item) => item.kind !== 'keep');
  const keepKeys = keepItems.map((item) => item.key);
  const refuse = (errors, summary) => ({ ok: false, taskKey: review.taskKey, dryRun, applied: [], appliedAt: null, errors, request: null, response: null, summary });

  // The record is read from the admin API even when every approved item is a
  // "keep": whether the checklist covers all data in scope is checked against
  // the live record before anything is marked applied.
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

  // A checklist that leaves out a piece of data cannot be trusted as a
  // complete review, so refuse until the gap is filled in.
  const scopeCheck = normalizeScope(review.scope);
  const scope = scopeCheck.ok ? scopeCheck.scope : DENOMINATION_DEFAULT_SCOPE;
  const omitted = missingTargets(review.phase, record, review.items, scope);
  if (omitted.length > 0) {
    const errors = omitted.map((target) => ({ key: '', message: `checklist omits ${target}; list every piece of data in scope before applying.` }));
    return refuse(errors, `Nothing written — the checklist omits ${omitted.length} target(s): ${omitted.join(', ')}`);
  }

  // Citations travel with every approved item, whether its data changed or was
  // confirmed as is. They are planned now and sent after the plan's own writes.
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

  // Deterministic §4 preflight on the state the approved items would produce
  // (shared/rules/authoring.js). Only findings on the targets being changed
  // block; unrelated pre-existing data is left alone.
  const preflight = preflightPlan({ phase: review.phase, record, plan, changeItems, allItems: review.items, scope });
  if (preflight.length > 0) {
    const errors = preflight.map((f) => ({ key: f.target, message: `[${f.rule}] ${f.message}` }));
    return refuse(errors, `Nothing written — ${errors.length} rule violation(s) in the approved items:\n- ` + preflight.map((f) => `[${f.rule}] ${f.target}: ${f.message}`).join('\n- '));
  }

  // Plans may need several sequential admin requests (question-hidden saves the
  // answer-scoring matrix through /scoring and the hidden weights through /hidden).
  // Citations come last: a citation is never stored without the value it describes.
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

/**
 * Apply several reviews serially, then refresh the repository exports once
 * (unless dryRun, refreshExports === false, or nothing was written).
 *
 * @param {string} cwd
 * @param {string[]} taskKeys
 * @param {{dryRun?: boolean, refreshExports?: boolean, pluginConfig?: any, env?: NodeJS.ProcessEnv, pipeline?: typeof runExportPipeline}} [options]
 */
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
    // Exports run against the same D1 the applied writes went to: local D1 for
    // a loopback admin API, remote otherwise. The D1 binding name is read from
    // the script itself; only --local is decided here.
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
