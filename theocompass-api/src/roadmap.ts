export const ROADMAP_STATUSES = [
  "not_started",
  "in_progress",
  "implemented_local",
  "implemented_live",
] as const;
export type RoadmapStatus = (typeof ROADMAP_STATUSES)[number];
type RoadmapEnv = {
  DB: D1Database;
  ADMIN_CODE?: string;
};
const STATUS_SET = new Set<string>(ROADMAP_STATUSES);
const CACHE_TTL_MS = 30_000;
type CachedRoadmap = { payload: string; expiresAt: number };
let cachedRoadmap: CachedRoadmap | null = null;
interface RoadmapPhaseRow {
  phase_index: number | string;
  title: string | null;
  label: string | null;
  goal: string | null;
}
interface RoadmapTaskRow {
  id: string | number;
  phase_index: number | string;
  task_index: number | string;
  sheet_id: string | null;
  name: string | null;
  description: string | null;
  type: string | null;
  owner_role: string | null;
  status: string | null;
  updated_at: string | null;
}
interface RoadmapTask {
  id: string;
  displayId: string;
  index: number;
  sheetId: string | null;
  name: string;
  description: string;
  type: string | null;
  role: string | null;
  status: RoadmapStatus;
  updatedAt: string | null;
}
interface RoadmapPhase {
  index: number;
  title: string;
  label: string;
  goal: string;
  counts: Record<RoadmapStatus, number>;
  tasks: RoadmapTask[];
}
interface RoadmapTaskResultRow {
  phase_index: number | string | null;
  task_index: number | string | null;
  status: string | null;
  updated_at: string | null;
}
export function invalidateRoadmapCache(): void {
  cachedRoadmap = null;
}
export function isRoadmapStatus(value: unknown): value is RoadmapStatus {
  return typeof value === "string" && STATUS_SET.has(value);
}
function emptyCounts(): Record<RoadmapStatus, number> {
  return {
    not_started: 0,
    in_progress: 0,
    implemented_local: 0,
    implemented_live: 0,
  };
}
function jsonError(error: string, status: number, headers: HeadersInit): Response {
  return new Response(JSON.stringify({ error }), { status, headers });
}
function codesMatch(provided: string, expected: string): boolean {
  if (provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < provided.length; i += 1) {
    diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}
const DEV_ADMIN_CODE = "mod";
export function isLocalRequest(request: Request): boolean {
  try {
    const host = new URL(request.url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}
export function isDevToolsRequest(
  request: Request,
  env: { DEV_TOOLS_CODE?: string }
): boolean {
  if (isLocalRequest(request)) return true;
  const expected = env.DEV_TOOLS_CODE?.trim();
  if (!expected) return false;
  const provided = request.headers.get("X-Dev-Tools-Code")?.trim();
  return provided ? codesMatch(provided, expected) : false;
}
function expectedAdminCode(request: Request, env: { ADMIN_CODE?: string }): string | null {
  const configured = env.ADMIN_CODE?.trim();
  if (configured) return configured;
  return isLocalRequest(request) ? DEV_ADMIN_CODE : null;
}
export type AdminGateFailure = {
  status: 401 | 503;
  error: string;
  code?: "admin_code_unset";
};
function adminGateFailure(
  request: Request,
  env: { ADMIN_CODE?: string },
  provided: string
): AdminGateFailure | null {
  const expected = expectedAdminCode(request, env);
  if (expected === null) {
    return {
      status: 503,
      error: "The moderator surface is disabled: this worker has no ADMIN_CODE secret.",
      code: "admin_code_unset",
    };
  }
  if (codesMatch(provided, expected)) return null;
  return { status: 401, error: "Invalid admin code." };
}
function adminRefusal(failure: AdminGateFailure, headers: HeadersInit): Response {
  const body: { ok: false; error: string; code?: string } = { ok: false, error: failure.error };
  if (failure.code) body.code = failure.code;
  return new Response(JSON.stringify(body), { status: failure.status, headers });
}
export function adminGate(
  request: Request,
  env: { ADMIN_CODE?: string },
  headers: HeadersInit
): Response | null {
  const failure = adminGateFailure(request, env, request.headers.get("x-admin-code") ?? "");
  return failure ? adminRefusal(failure, headers) : null;
}
export async function adminGateFromBody(
  request: Request,
  env: { ADMIN_CODE?: string },
  headers: HeadersInit
): Promise<Response | null> {
  let code = "";
  try {
    code = await readAdminCode(request);
  } catch {
    code = "";
  }
  const failure = adminGateFailure(request, env, code);
  return failure ? adminRefusal(failure, headers) : null;
}
async function readAdminCode(request: Request): Promise<string> {
  const headerCode = request.headers.get("x-admin-code");
  if (headerCode) return headerCode;
  try {
    const body = (await request.json()) as { code?: unknown };
    return typeof body?.code === "string" ? body.code : "";
  } catch {
    return "";
  }
}
export async function handleGetRoadmap(env: RoadmapEnv, headers: HeadersInit): Promise<Response> {
  const now = Date.now();
  if (cachedRoadmap && cachedRoadmap.expiresAt > now) {
    return new Response(cachedRoadmap.payload, { headers });
  }
  const [phaseResult, taskResult] = await env.DB.batch([
    env.DB.prepare(
      "SELECT phase_index, title, label, goal FROM roadmap_phases ORDER BY phase_index"
    ),
    env.DB.prepare(
      `SELECT id, phase_index, task_index, sheet_id, name, description, type, owner_role, status, updated_at
       FROM roadmap_tasks
       ORDER BY phase_index, task_index`
    ),
  ]);
  const phases: RoadmapPhase[] = ((phaseResult.results ?? []) as RoadmapPhaseRow[]).map((row) => ({
    index: Number(row.phase_index),
    title: String(row.title ?? ""),
    label: String(row.label ?? ""),
    goal: String(row.goal ?? ""),
    counts: emptyCounts(),
    tasks: [],
  }));
  const byIndex = new Map<number, (typeof phases)[number]>();
  for (const phase of phases) byIndex.set(phase.index, phase);
  const totals = { tasks: 0, byStatus: emptyCounts() };
  for (const row of (taskResult.results ?? []) as RoadmapTaskRow[]) {
    const phase = byIndex.get(Number(row.phase_index));
    if (!phase) continue; // orphaned task: ignore rather than invent a phase
    const status: RoadmapStatus = isRoadmapStatus(row.status) ? row.status : "not_started";
    phase.counts[status] += 1;
    totals.byStatus[status] += 1;
    totals.tasks += 1;
    phase.tasks.push({
      id: String(row.id),
      displayId: `${row.phase_index}.${row.task_index}`,
      index: Number(row.task_index),
      sheetId: row.sheet_id ?? null,
      name: String(row.name ?? ""),
      description: String(row.description ?? ""),
      type: row.type ?? null,
      role: row.owner_role ?? null,
      status,
      updatedAt: row.updated_at ?? null,
    });
  }
  const payload = JSON.stringify({
    status: "success",
    data: { totals, phases },
    updatedAt: new Date().toISOString(),
  });
  cachedRoadmap = { payload, expiresAt: now + CACHE_TTL_MS };
  return new Response(payload, { headers });
}
export async function handleUnlockRoadmap(
  request: Request,
  env: RoadmapEnv,
  headers: HeadersInit
): Promise<Response> {
  const denied = await adminGateFromBody(request, env, headers);
  if (denied) return denied;
  return new Response(JSON.stringify({ status: "success", data: { unlocked: true } }), { headers });
}
export async function handlePatchRoadmapTask(
  request: Request,
  env: RoadmapEnv,
  headers: HeadersInit,
  taskId: string
): Promise<Response> {
  const denied = adminGate(request, env, headers);
  if (denied) return denied;
  let body: { status?: unknown };
  try {
    body = (await request.json()) as { status?: unknown };
  } catch {
    return jsonError("Expected a JSON body.", 400, headers);
  }
  if (!isRoadmapStatus(body?.status)) {
    return jsonError(`status must be one of: ${ROADMAP_STATUSES.join(", ")}`, 400, headers);
  }
  const result = await env.DB.prepare(
    "UPDATE roadmap_tasks SET status = ?, updated_at = datetime('now') WHERE id = ?"
  )
    .bind(body.status, taskId)
    .run();
  if (!result.meta || result.meta.changes === 0) {
    return jsonError(`No task with id "${taskId}".`, 404, headers);
  }
  invalidateRoadmapCache();
  const row = await env.DB.prepare(
    `SELECT id, phase_index, task_index, status, updated_at
     FROM roadmap_tasks WHERE id = ?`
  )
    .bind(taskId)
    .first<RoadmapTaskResultRow>();
  return new Response(
    JSON.stringify({
      status: "success",
      data: {
        id: taskId,
        displayId: row ? `${row.phase_index}.${row.task_index}` : null,
        status: row?.status ?? body.status,
        updatedAt: row?.updated_at ?? null,
      },
    }),
    { headers }
  );
}
