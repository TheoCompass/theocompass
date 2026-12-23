import { ApiError, request as sharedRequest } from "../../../lib/http";
import { RuleErrors, type RuleFinding } from "./questions/_api";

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
  /** 15–25 word note on what this source says about this answer, or why it is inferred. */
  description: string;
  url: string | null;
  retrieved_at: string | null;
  /** 1 when this reference is an inferred basis (no written source, URL empty). */
  is_inferred: number;
  /** Evidence strength: what certainty this citation can support (rules §3.3). */
  source_strength: SourceStrength;
  created_at: string;
}

/** Evidence strength vocabulary, owned by shared/rules/provenance.js. */
export const WRITTEN_SOURCE_STRENGTHS = [
  "primary",
  "strong_secondary",
  "secondary",
  "contested",
] as const;
export type WrittenSourceStrength = (typeof WRITTEN_SOURCE_STRENGTHS)[number];
export type SourceStrength = WrittenSourceStrength | "inferred";

export const SOURCE_STRENGTH_SHORT: Record<SourceStrength, string> = {
  primary: "Primary",
  strong_secondary: "Strong secondary",
  secondary: "Secondary",
  contested: "Contested",
  inferred: "Inferred",
};

export const SOURCE_STRENGTH_OPTIONS: Array<{ value: WrittenSourceStrength; label: string }> = [
  { value: "primary", label: "Primary — official document" },
  { value: "strong_secondary", label: "Strong secondary — settled scholarship" },
  { value: "secondary", label: "Secondary — credible source (default)" },
  { value: "contested", label: "Contested — debated secondary source" },
];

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
  description?: string;
  url?: string | null;
  retrieved_at?: string | null;
  is_inferred?: boolean | number;
  source_strength?: SourceStrength;
}

export type SourceRefPatch = Partial<
  Pick<
    SourceRefInput,
    "field_name" | "citation_text" | "description" | "url" | "retrieved_at" | "is_inferred" | "source_strength"
  >
>;

/**
 * Runs an admin request through the shared transport and maps validation
 * findings back to the `RuleErrors` the editors already render.
 */
async function request<T>(path: string, code: string, init: RequestInit = {}): Promise<T> {
  try {
    return await sharedRequest<T>(path, init, {
      adminCode: code,
      fallback: "The request failed",
    });
  } catch (error) {
    if (error instanceof ApiError && error.status !== null && error.status !== 401) {
      const body = error.body as { errors?: RuleFinding[]; warnings?: RuleFinding[] } | null;
      if (Array.isArray(body?.errors) && body.errors.length > 0) {
        throw new RuleErrors(body.errors, body.warnings ?? []);
      }
    }
    throw error;
  }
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
