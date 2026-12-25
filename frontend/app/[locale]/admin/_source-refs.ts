import { ApiError, request as sharedRequest } from "../../../lib/http";
import { RuleErrors, type RuleFinding } from "./questions/_api";
export interface SourceRef {
  id: number;
  table_name: string;
  row_id: string;
  field_name: string | null;
  citation_text: string;
  description: string;
  url: string | null;
  retrieved_at: string | null;
  is_inferred: number;
  source_strength: SourceStrength;
  created_at: string;
}
export const WRITTEN_SOURCE_STRENGTHS = [
  "primary",
  "strong_secondary",
  "secondary",
  "contested",
] as const;
export type WrittenSourceStrength = (typeof WRITTEN_SOURCE_STRENGTHS)[number];
export type SourceStrength = WrittenSourceStrength | "inferred";
export const SOURCE_STRENGTH_SHORT: Record<SourceStrength, string> = {
  primary: "Official document",
  strong_secondary: "Settled scholarship",
  secondary: "Credible outside source",
  contested: "Contested scholarship",
  inferred: "Inferred basis",
};
export const SOURCE_STRENGTH_OPTIONS: Array<{ value: WrittenSourceStrength; label: string }> = [
  { value: "primary", label: "Official denominational document" },
  { value: "strong_secondary", label: "Settled scholarship" },
  { value: "secondary", label: "Credible outside source (default)" },
  { value: "contested", label: "Contested scholarship" },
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
export async function fetchSourceRefs(
  code: string,
  tableName: string,
  rowId: string,
): Promise<SourceRef[]> {
  const query = `?table=${encodeURIComponent(tableName)}&row=${encodeURIComponent(rowId)}`;
  const body = await request<SourceRefList>(`/api/admin/source-refs${query}`, code);
  return body.refs;
}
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
export async function deleteSourceRef(code: string, id: number): Promise<void> {
  await request<{ ok: boolean; deleted: boolean }>(
    `/api/admin/source-refs/${encodeURIComponent(String(id))}`,
    code,
    { method: "DELETE" },
  );
}
