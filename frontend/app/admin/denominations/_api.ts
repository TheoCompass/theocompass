// Admin denomination editor — API client.
//
// The worker speaks the CSV validator's language (one `answer_text` cell per
// question), so these types are the bridge between that shape and the form.

import { getApiUrl } from "../../christian-denominations/_helpers";

/** Same message both queues use for a refused moderator code. */
export const CODE_REFUSED = "That code is no longer accepted.";

export interface ValidationSummary {
  ok: boolean;
  error_count: number;
  first_error: string | null;
}

export interface DenominationError {
  row: number;
  column: string;
  rule: string;
  message: string;
}

/** Thrown for the worker's 422 so the form can render the same errors the CSV validator does. */
export class RuleErrors extends Error {
  readonly errors: DenominationError[];

  constructor(errors: DenominationError[]) {
    super(errors[0]?.message ?? "That save did not pass validation.");
    this.name = "RuleErrors";
    this.errors = errors;
  }
}

export interface DenominationSummary {
  id: string;
  name: string;
  family: string;
  is_active: boolean;
  answer_count: number;
  quick_answered: number;
  quick_total: number;
  validation: ValidationSummary;
}

export type DenominationFilter = "all" | "active" | "errors" | "missing_quick";

export interface DenominationList {
  ok: boolean;
  filter: DenominationFilter;
  limit: number;
  offset: number;
  total: number;
  quick_total: number;
  data: DenominationSummary[];
}

export interface AnswerOptionView {
  id: string;
  answer_text: string;
  theological_label: string | null;
  description: string | null;
}

export interface QuestionView {
  id: string;
  category_code: string | null;
  full_text: string;
  modes: { quick: boolean; standard: boolean; deep: boolean };
  display_order: { quick: number | null; standard: number | null; deep: number | null };
  options: AnswerOptionView[];
}

export interface AnswerView {
  question_id: string;
  answer_text: string;
  certainty: string;
  tolerance: string;
}

export interface DenominationFields {
  id: string;
  name: string;
  family: string;
  founded_year: string | null;
  region_origin: string | null;
  description: string | null;
  is_active: boolean;
  est_members_global: number | null;
}

export interface DenominationDetail {
  ok: boolean;
  data: {
    denomination: DenominationFields;
    answers: AnswerView[];
    questions: QuestionView[];
    families: string[];
    axis_keys: string[];
    scoring: Record<string, Record<string, number | null>>;
    updated_at: string | null;
    counts: { quick: number; standard: number; deep: number; answered: number };
    validation: ValidationSummary;
  };
}

export interface SavedDenomination {
  denomination: DenominationFields;
  answers: AnswerView[];
  validation: ValidationSummary;
}

export interface SavePayload {
  name: string;
  family: string;
  is_active: boolean;
  founded_year: string | null;
  region_origin: string | null;
  description: string | null;
  est_members_global: number | null;
  answers: AnswerView[];
}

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
    | (T & { error?: string; errors?: DenominationError[] })
    | null;
  if (!response.ok) {
    if (body?.errors && body.errors.length > 0) {
      throw new RuleErrors(body.errors);
    }
    throw new Error(body?.error ?? "The request failed.");
  }
  if (body === null) {
    throw new Error("The response was empty.");
  }
  return body;
}

export function fetchDenominations(
  code: string,
  filter: DenominationFilter,
): Promise<DenominationList> {
  return request<DenominationList>(
    `/api/admin/denominations?filter=${encodeURIComponent(filter)}&limit=250`,
    code,
  );
}

export function fetchDenomination(code: string, id: string): Promise<DenominationDetail> {
  return request<DenominationDetail>(`/api/admin/denominations/${encodeURIComponent(id)}`, code);
}

export async function saveDenomination(
  code: string,
  id: string,
  method: "POST" | "PATCH",
  payload: SavePayload,
): Promise<SavedDenomination> {
  const body = await request<{ ok: boolean; data: SavedDenomination }>(
    `/api/admin/denominations/${encodeURIComponent(id)}`,
    code,
    {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return body.data;
}

/* ---- Slice 5: the denomination matrix ------------------------------------
 *
 * The matrix is a filtered view: the filter travels with every read and every
 * write, so a save can only touch a cell the author was shown. These types
 * mirror the worker payload in admin-denomination-matrix.ts.
 */

export type MatrixFilterMode = "quick" | "standard" | "deep" | "all";

export interface MatrixFilter {
  mode: MatrixFilterMode;
  category: string;
  qtext: string;
  active: boolean;
  family: string;
  name: string;
  denomination: string;
}

export interface MatrixRow {
  id: string;
  name: string;
  family: string;
  is_active: boolean;
}

export interface MatrixColumn {
  id: string;
  category_code: string;
  full_text: string;
}

export interface MatrixOption {
  id: string;
  answer_text: string;
}

export interface MatrixCell {
  denomination_id: string;
  question_id: string;
  answer_text: string;
  option_id: string | null;
  certainty: string | null;
  tolerance: string | null;
  matched: boolean;
}

export interface MatrixWarning {
  denomination_id: string;
  question_id: string;
  answer_text: string;
  rule: string;
  message: string;
}

export interface MatrixCellError {
  denomination_id: string;
  question_id: string;
  rule: string;
  message: string;
}

export interface MatrixPayload {
  ok: boolean;
  filter: MatrixFilter;
  rows: MatrixRow[];
  columns: MatrixColumn[];
  cells: MatrixCell[];
  options: Record<string, MatrixOption[]>;
  families: string[];
  categories: string[];
  warnings: MatrixWarning[];
}

export interface MatrixChange {
  denomination_id: string;
  question_id: string;
  option_id: string;
  certainty: string;
  tolerance: string;
}

/** Thrown for the matrix 422, whose per-cell errors are not the CSV row/column shape. */
export class MatrixRuleErrors extends Error {
  readonly errors: MatrixCellError[];

  constructor(errors: MatrixCellError[]) {
    super(errors[0]?.message ?? "That save did not pass validation.");
    this.name = "MatrixRuleErrors";
    this.errors = errors;
  }
}

/** The same filter terms the worker parses, as a query string. */
export function matrixQuery(filter: MatrixFilter): string {
  const params = new URLSearchParams();
  params.set("mode", filter.mode);
  params.set("active", filter.active ? "1" : "0");
  if (filter.category !== "") params.set("category", filter.category);
  if (filter.qtext !== "") params.set("qtext", filter.qtext);
  if (filter.family !== "") params.set("family", filter.family);
  if (filter.name !== "") params.set("q", filter.name);
  if (filter.denomination !== "") params.set("denomination", filter.denomination);
  return params.toString();
}

export function fetchDenominationMatrix(
  code: string,
  filter: MatrixFilter,
): Promise<MatrixPayload> {
  return request<MatrixPayload>(
    "/api/admin/denominations/matrix?" + matrixQuery(filter),
    code,
  );
}

/** PATCH every changed cell in one request; the worker derives the answer text. */
export async function saveDenominationMatrix(
  code: string,
  changes: MatrixChange[],
  filter: MatrixFilter,
): Promise<{ updated: number; warnings: MatrixWarning[] }> {
  const response = await fetch(getApiUrl() + "/api/admin/denominations/matrix", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Code": code,
    },
    body: JSON.stringify({ changes, filter }),
  });
  if (response.status === 401) {
    throw new Error(CODE_REFUSED);
  }
  const body = (await response.json().catch(() => null)) as
    | {
        ok?: boolean;
        error?: string;
        errors?: MatrixCellError[];
        warnings?: MatrixWarning[];
        updated?: number;
      }
    | null;
  if (!response.ok) {
    if (body?.errors && body.errors.length > 0) {
      throw new MatrixRuleErrors(body.errors);
    }
    throw new Error(body?.error ?? "The save failed.");
  }
  if (body === null) {
    throw new Error("The response was empty.");
  }
  return { updated: body.updated ?? 0, warnings: body.warnings ?? [] };
}
