// Admin question editor — API client.
//
// The worker owns the batch write and the validation; this module is only the
// typed surface between the list/edit forms and the D1 rows behind them. The
// shape mirrors `theocompass-api/src/admin-questions.ts`.

import { getApiUrl } from "../../christian-denominations/_helpers";

/** Same message the other moderator queues use for a refused code. */
export const CODE_REFUSED = "That code is no longer accepted.";

/** One rule finding, as shared/rules reports it. */
export interface RuleFinding {
  row: number;
  column: string;
  rule: string;
  message: string;
}

export interface ValidationSummary {
  ok: boolean;
  error_count: number;
  warning_count: number;
  first_error: string | null;
  first_warning: string | null;
}

/** Thrown for the worker's 422 so the form renders the same findings the server ran. */
export class RuleErrors extends Error {
  readonly errors: RuleFinding[];
  readonly warnings: RuleFinding[];

  constructor(errors: RuleFinding[], warnings: RuleFinding[] = []) {
    super(errors[0]?.message ?? "That save did not pass validation.");
    this.name = "RuleErrors";
    this.errors = errors;
    this.warnings = warnings;
  }
}

export interface ModeFlags {
  quick: boolean;
  standard: boolean;
  deep: boolean;
}

export interface DisplayOrder {
  quick: number | null;
  standard: number | null;
  deep: number | null;
}

export type QuestionFilter =
  | "all"
  | "quick"
  | "standard"
  | "deep"
  | "needs-scoring"
  | "missing-options";

export interface QuestionSummary {
  id: string;
  category_code: string;
  full_text: string;
  priority_score: number | null;
  modes: ModeFlags;
  display_order: DisplayOrder;
  option_count: number;
  scored_count: number;
  needs_scoring: boolean;
  validation: ValidationSummary;
}

export interface QuestionList {
  ok: boolean;
  filter: QuestionFilter;
  limit: number;
  total: number;
  categories: string[];
  axis_keys: string[];
  data: QuestionSummary[];
}

export interface ScoringVector {
  [axis: string]: number | null;
}

export interface AnswerOptionView {
  id: string;
  answer_text: string;
  theological_label: string;
  description: string;
  /** Null when the option has no answer_scoring row (the pairing error). */
  scoring: ScoringVector | null;
}

export interface QuestionRecordView {
  id: string;
  category_code: string;
  full_text: string;
  priority_score: number | null;
  modes: ModeFlags;
  display_order: DisplayOrder;
  options: AnswerOptionView[];
  option_count: number;
  scored_count: number;
  validation: ValidationSummary;
}

export interface QuestionDetail {
  ok: boolean;
  record: QuestionRecordView;
  categories: string[];
  axis_keys: string[];
  warnings: RuleFinding[];
}

export interface SavedQuestion {
  ok: boolean;
  record: QuestionRecordView;
  errors: RuleFinding[];
  warnings: RuleFinding[];
}

/** What the form submits per option: no scoring — slice 2 never writes it. */
export interface SubmittedOption {
  id: string;
  answer_text: string;
  theological_label: string;
  description: string | null;
}

export interface SaveQuestionPayload {
  full_text: string;
  category_code: string;
  priority_score: number | string | null;
  include_quick: 0 | 1;
  include_standard: 0 | 1;
  include_deep: 0 | 1;
  display_order_quick: number | null;
  display_order_standard: number | null;
  display_order_deep: number | null;
  options: SubmittedOption[];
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

export function fetchQuestions(
  code: string,
  filter: QuestionFilter,
  limit = 200,
): Promise<QuestionList> {
  return request<QuestionList>(
    `/api/admin/questions?filter=${encodeURIComponent(filter)}&limit=${limit}`,
    code,
  );
}

export function fetchQuestion(code: string, id: string): Promise<QuestionDetail> {
  return request<QuestionDetail>(`/api/admin/questions/${encodeURIComponent(id)}`, code);
}

export async function createQuestion(
  code: string,
  payload: SaveQuestionPayload,
): Promise<SavedQuestion> {
  return request<SavedQuestion>("/api/admin/questions", code, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function saveQuestion(
  code: string,
  id: string,
  payload: SaveQuestionPayload,
): Promise<SavedQuestion> {
  return request<SavedQuestion>(`/api/admin/questions/${encodeURIComponent(id)}`, code, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
