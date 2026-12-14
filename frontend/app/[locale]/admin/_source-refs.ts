import { getApiUrl } from "../christian-denominations/_helpers";
import { CODE_REFUSED, RuleErrors, type RuleFinding } from "./questions/_api";

/**
 * One row of `source_refs`: the citation behind a record, optionally tied to a
 * single field. The admin editors read and write these through the worker's
 * `/api/admin/source-refs` routes, all of which sit behind X-Admin-Code.
 */
export interface SourceRef {
  id: number;
  table_name: string;
  row_id: string;
  field_name: string | null;
  citation_text: string;
  url: string | null;
  retrieved_at: string | null;
  created_at: string;
}

export interface SourceRefList {
  ok: boolean;
  refs: SourceRef[];
}

export interface SavedSourceRef {
  ok: boolean;
  ref: SourceRef;
  errors?: RuleFinding[];
  warnings?: RuleFinding[];
}

export interface SourceRefInput {
  table_name: string;
  row_id: string;
  field_name?: string | null;
  citation_text: string;
  url?: string | null;
  retrieved_at?: string | null;
}

export type SourceRefPatch = Partial<
  Pick<SourceRefInput, "field_name" | "citation_text" | "url" | "retrieved_at">
>;

async function request<T>(path: string, code: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${getApiUrl()}${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      "X-Admin-Code": code,
    },
  });
  if (response.status === 401) {
    throw new Error(CODE_REFUSED);
  }
  const body = (await response.json().catch(() => null)) as
    | (T & { error?: string; errors?: RuleFinding[]; warnings?: RuleFinding[] })
    | null;
  if (!response.ok) {
    if (body?.errors && body.errors.length > 0) {
      throw new RuleErrors(body.errors, body.warnings ?? []);
    }
    throw new Error(body?.error ?? "The request failed.");
  }
  if (body === null) {
    throw new Error("The response was empty.");
  }
  return body;
}

/** GET /api/admin/source-refs?table=&row= — newest last, as the worker orders them. */
export async function fetchSourceRefs(
  code: string,
  tableName: string,
  rowId: string,
): Promise<SourceRef[]> {
  const query = `?table=${encodeURIComponent(tableName)}&row=${encodeURIComponent(rowId)}`;
  const body = await request<SourceRefList>(`/api/admin/source-refs${query}`, code);
  return body.refs;
}

/** POST /api/admin/source-refs — 201 with the created row. */
export async function createSourceRef(
  code: string,
  input: SourceRefInput,
): Promise<SourceRef> {
  const body = await request<SavedSourceRef>("/api/admin/source-refs", code, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return body.ref;
}

/** PATCH /api/admin/source-refs/:id — a partial update of one citation. */
export async function updateSourceRef(
  code: string,
  id: number,
  patch: SourceRefPatch,
): Promise<SourceRef> {
  const body = await request<SavedSourceRef>(
    `/api/admin/source-refs/${encodeURIComponent(String(id))}`,
    code,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    },
  );
  return body.ref;
}

/** DELETE /api/admin/source-refs/:id — the worker answers `{ ok, deleted: true }`. */
export async function deleteSourceRef(code: string, id: number): Promise<void> {
  await request<{ ok: boolean; deleted: boolean }>(
    `/api/admin/source-refs/${encodeURIComponent(String(id))}`,
    code,
    { method: "DELETE" },
  );
}
