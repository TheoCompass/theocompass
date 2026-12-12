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
  url: string | null;
  retrieved_at: string | null;
  created_at: string;
}

const SELECT_REF = `SELECT id, table_name, row_id, field_name, citation_text, url,
                           retrieved_at, created_at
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

/** The reference as the wire and the rule spell it. */
function readRef(body: Record<string, unknown>): Record<string, unknown> {
  return {
    table_name: textOrNull(body.table_name),
    row_id: textOrNull(body.row_id),
    field_name: textOrNull(body.field_name),
    citation_text: textOrNull(body.citation_text),
    url: textOrNull(body.url),
    retrieved_at: textOrNull(body.retrieved_at),
  };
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
  const ref = readRef(body);
  const parsed = validateSourceRef(ref);
  if (!parsed.ok) {
    return json({ ok: false, errors: parsed.errors, warnings: parsed.warnings }, 422, headers);
  }
  const result = await env.DB
    .prepare(
      `INSERT INTO source_refs (table_name, row_id, field_name, citation_text, url, retrieved_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(ref.table_name, ref.row_id, ref.field_name, ref.citation_text, ref.url, ref.retrieved_at)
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
    url: body.url === undefined ? existing.url : textOrNull(body.url),
    retrieved_at:
      body.retrieved_at === undefined ? existing.retrieved_at : textOrNull(body.retrieved_at),
  };
  const parsed = validateSourceRef(merged);
  if (!parsed.ok) {
    return json({ ok: false, errors: parsed.errors, warnings: parsed.warnings }, 422, headers);
  }
  await env.DB
    .prepare(
      `UPDATE source_refs
          SET table_name = ?, row_id = ?, field_name = ?, citation_text = ?, url = ?, retrieved_at = ?
        WHERE id = ?`,
    )
    .bind(
      merged.table_name,
      merged.row_id,
      merged.field_name,
      merged.citation_text,
      merged.url,
      merged.retrieved_at,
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

export { SOURCE_TABLES };
