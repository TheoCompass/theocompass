// Admin source references — slice 4.
//
// Provenance is independent of the record it describes: a citation is added and
// removed through these endpoints, never through a record's batch save, so a
// record edit can never silently drop its sources. The rule (allowed tables,
// citation, URL, date) is shared/rules/provenance.js, imported here and by the
// editor panels, so the two agree on what a citation is.

import { SOURCE_TABLES, validateSourceRef } from "../../shared/rules/index.js";

import type { AdminEnv } from "./admin-denominations";

interface SourceRefRow {
  id: number;
  table_name: string;
  row_id: string;
  field_name: string | null;
  citation_text: string;
  description: string;
  url: string | null;
  retrieved_at: string | null;
  is_inferred: number;
  source_strength: string;
  created_at: string;
}

const SELECT_REF = `SELECT id, table_name, row_id, field_name, citation_text, description, url,
                           retrieved_at, is_inferred, source_strength, created_at
                      FROM source_refs`;

function json(body: unknown, status: number, headers: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "content-type": "application/json; charset=utf-8" },
  });
}

function textOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === "" ? null : text;
}

/** True/1 spell the inferred flag; anything else is passed through for the rule to reject. */
function inferredValue(value: unknown): unknown {
  if (value === true || value === 1 || value === "1") return 1;
  if (value === false || value === 0 || value === "0") return 0;
  return value;
}

/** The reference as the wire and the rule spell it. */
function readRef(body: Record<string, unknown>): Record<string, unknown> {
  return {
    table_name: textOrNull(body.table_name),
    row_id: textOrNull(body.row_id),
    field_name: textOrNull(body.field_name),
    citation_text: textOrNull(body.citation_text),
    description: typeof body.description === "string" ? body.description.trim() : textOrNull(body.description) ?? "",
    url: textOrNull(body.url),
    retrieved_at: textOrNull(body.retrieved_at),
    is_inferred: inferredValue(body.is_inferred),
    source_strength: textOrNull(body.source_strength),
  };
}

/**
 * Resolve the strength a row is stored with: an inferred basis is always
 * `inferred`; a written source with no strength given is a credible secondary
 * source. A contradictory strength passes through for the rule to reject.
 */
function withStrength(ref: Record<string, unknown>): Record<string, unknown> {
  const inferred = ref.is_inferred === 1;
  const strength = textOrNull(ref.source_strength);
  if (inferred) return { ...ref, source_strength: strength ?? "inferred" };
  return { ...ref, source_strength: strength ?? "secondary" };
}

async function readJsonObject(
  request: Request,
  headers: HeadersInit,
): Promise<Record<string, unknown> | Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "The request body must be JSON." }, 400, headers);
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "The request body must be a JSON object." }, 400, headers);
  }
  return body as Record<string, unknown>;
}

async function findRef(env: AdminEnv, id: string): Promise<SourceRefRow | null> {
  const row = await env.DB.prepare(`${SELECT_REF} WHERE id = ?`)
    .bind(Number(id))
    .first<SourceRefRow>();
  return row === null || row === undefined ? null : row;
}

/** GET /api/admin/source-refs?table=...&row=... */
export async function handleListSourceRefs(
  env: AdminEnv,
  headers: HeadersInit,
  url: URL,
): Promise<Response> {
  const table = (url.searchParams.get("table") ?? "").trim();
  const rowId = (url.searchParams.get("row") ?? "").trim();
  if (table === "") {
    return json(
      { ok: false, error: `table is required and must be one of ${SOURCE_TABLES.join(", ")}.` },
      400,
      headers,
    );
  }
  if (!SOURCE_TABLES.includes(table)) {
    return json(
      { ok: false, error: `Unknown table ${JSON.stringify(table)}.` },
      400,
      headers,
    );
  }
  const statement =
    rowId === ""
      ? env.DB.prepare(`${SELECT_REF} WHERE table_name = ? ORDER BY id`).bind(table)
      : env.DB.prepare(`${SELECT_REF} WHERE table_name = ? AND row_id = ? ORDER BY id`).bind(
          table,
          rowId,
        );
  const result = await statement.all<SourceRefRow>();
  return json({ ok: true, refs: result.results ?? [] }, 200, headers);
}

/** POST /api/admin/source-refs */
export async function handleCreateSourceRef(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
): Promise<Response> {
  const body = await readJsonObject(request, headers);
  if (body instanceof Response) return body;
  const ref = withStrength(readRef(body));
  const parsed = validateSourceRef(ref);
  if (!parsed.ok) {
    return json({ ok: false, errors: parsed.errors, warnings: parsed.warnings }, 422, headers);
  }
  const result = await env.DB
    .prepare(
      `INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      ref.table_name,
      ref.row_id,
      ref.field_name,
      ref.citation_text,
      ref.description ?? "",
      ref.url,
      ref.retrieved_at,
      ref.is_inferred === 1 ? 1 : 0,
      ref.source_strength,
    )
    .run();
  const id = (result.meta as { last_row_id?: number }).last_row_id;
  const created = id === undefined ? null : await findRef(env, String(id));
  return json({ ok: true, ref: created, errors: [], warnings: [] }, 201, headers);
}

/** PATCH /api/admin/source-refs/:id — a partial update, validated as a whole. */
export async function handleUpdateSourceRef(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
  id: string,
): Promise<Response> {
  const existing = await findRef(env, id);
  if (existing === null) {
    return json({ ok: false, error: `Source reference ${id} was not found.` }, 404, headers);
  }
  const body = await readJsonObject(request, headers);
  if (body instanceof Response) return body;
  const merged: Record<string, unknown> = {
    table_name: body.table_name === undefined ? existing.table_name : textOrNull(body.table_name),
    row_id: body.row_id === undefined ? existing.row_id : textOrNull(body.row_id),
    field_name: body.field_name === undefined ? existing.field_name : textOrNull(body.field_name),
    citation_text:
      body.citation_text === undefined ? existing.citation_text : textOrNull(body.citation_text),
    description:
      body.description === undefined
        ? existing.description ?? ""
        : typeof body.description === "string"
          ? body.description.trim()
          : textOrNull(body.description) ?? "",
    url: body.url === undefined ? existing.url : textOrNull(body.url),
    retrieved_at:
      body.retrieved_at === undefined ? existing.retrieved_at : textOrNull(body.retrieved_at),
    is_inferred:
      body.is_inferred === undefined ? existing.is_inferred : inferredValue(body.is_inferred),
    source_strength:
      body.source_strength === undefined ? existing.source_strength : textOrNull(body.source_strength),
  };
  const resolved = withStrength(merged);
  const parsed = validateSourceRef(resolved);
  if (!parsed.ok) {
    return json({ ok: false, errors: parsed.errors, warnings: parsed.warnings }, 422, headers);
  }
  await env.DB
    .prepare(
      `UPDATE source_refs
          SET table_name = ?, row_id = ?, field_name = ?, citation_text = ?, description = ?, url = ?, retrieved_at = ?,
              is_inferred = ?, source_strength = ?
        WHERE id = ?`,
    )
    .bind(
      resolved.table_name,
      resolved.row_id,
      resolved.field_name,
      resolved.citation_text,
      resolved.description ?? "",
      resolved.url,
      resolved.retrieved_at,
      resolved.is_inferred === 1 ? 1 : 0,
      resolved.source_strength,
      Number(id),
    )
    .run();
  const updated = await findRef(env, id);
  return json({ ok: true, ref: updated, errors: [], warnings: [] }, 200, headers);
}

/** DELETE /api/admin/source-refs/:id */
export async function handleDeleteSourceRef(
  env: AdminEnv,
  headers: HeadersInit,
  id: string,
): Promise<Response> {
  const existing = await findRef(env, id);
  if (existing === null) {
    return json({ ok: false, error: `Source reference ${id} was not found.` }, 404, headers);
  }
  await env.DB.prepare("DELETE FROM source_refs WHERE id = ?").bind(Number(id)).run();
  return json({ ok: true, deleted: true, id: existing.id }, 200, headers);
}

/**
 * POST /api/admin/source-refs/bulk — record a whole scope's citations in one
 * write. Each row is validated on its own; a bad row is reported in `rejected`
 * without discarding the valid ones. Re-sending an already stored citation is
 * a no-op counted in `skipped`, so the call is safe to retry after a failure.
 */
export async function handleBulkCreateSourceRefs(
  request: Request,
  env: AdminEnv,
  headers: HeadersInit,
): Promise<Response> {
  const body = await readJsonObject(request, headers);
  if (body instanceof Response) return body;
  const refs = body.refs;
  if (!Array.isArray(refs) || refs.length === 0) {
    return json(
      { ok: false, error: "refs is required and must be a non-empty array of source references." },
      400,
      headers,
    );
  }
  if (refs.length > 500) {
    return json({ ok: false, error: "refs is limited to 500 rows per request." }, 400, headers);
  }
  const inserted: SourceRefRow[] = [];
  const rejected: Array<{ index: number; errors: unknown[]; warnings?: unknown[] }> = [];
  let skipped = 0;
  let updated = 0;
  for (let index = 0; index < refs.length; index++) {
    const raw = refs[index];
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      rejected.push({
        index,
        errors: [{ rule: "source_ref_shape", message: "each ref must be a JSON object." }],
      });
      continue;
    }
    const ref = withStrength(readRef(raw as Record<string, unknown>));
    const parsed = validateSourceRef(ref);
    if (!parsed.ok) {
      rejected.push({ index, errors: parsed.errors, warnings: parsed.warnings });
      continue;
    }
    const existing = await env.DB
      .prepare(
        `SELECT id, description FROM source_refs
          WHERE table_name = ? AND row_id = ? AND COALESCE(field_name, '') = ?
            AND citation_text = ? AND COALESCE(url, '') = ? AND is_inferred = ? AND source_strength = ?
          LIMIT 1`,
      )
      .bind(
        ref.table_name,
        ref.row_id,
        ref.field_name ?? "",
        ref.citation_text,
        ref.url ?? "",
        ref.is_inferred === 1 ? 1 : 0,
        ref.source_strength,
      )
      .first<{ id: number; description: string | null }>();
    if (existing !== null && existing !== undefined) {
      const wanted = String(ref.description ?? "");
      // A re-save can add or correct the short explanation without minting a
      // duplicate citation row. An empty incoming note never erases an
      // existing one (older callers simply omit the field).
      if (wanted.trim() !== "" && wanted !== (existing.description ?? "")) {
        await env.DB
          .prepare("UPDATE source_refs SET description = ? WHERE id = ?")
          .bind(wanted, existing.id)
          .run();
        updated++;
      } else {
        skipped++;
      }
      continue;
    }
    const result = await env.DB
      .prepare(
        `INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        ref.table_name,
        ref.row_id,
        ref.field_name,
        ref.citation_text,
        ref.description ?? "",
        ref.url,
        ref.retrieved_at,
        ref.is_inferred === 1 ? 1 : 0,
        ref.source_strength,
      )
      .run();
    const id = (result.meta as { last_row_id?: number }).last_row_id;
    const created = id === undefined ? null : await findRef(env, String(id));
    if (created) inserted.push(created);
  }
  return json(
    { ok: true, inserted: inserted.length, updated, skipped, rejected, refs: inserted },
    rejected.length > 0 ? 200 : 201,
    headers,
  );
}

export { SOURCE_TABLES };
