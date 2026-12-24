import { ApiError, request as sharedRequest } from "../../../../lib/http.ts";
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
  | "missing-options"
  | "errors";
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
  hidden_dimensions?: ScoringVector | null;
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
export type ScoringAxisInput = number | string;
export type ScoringAxes = Record<string, ScoringAxisInput>;
export interface SavedHiddenDimensions {
  ok: boolean;
  record: {
    question_id: string;
    hidden_dimensions: ScoringVector | null;
  };
  errors: RuleFinding[];
  warnings: RuleFinding[];
}
export function saveHiddenDimensions(
  code: string,
  questionId: string,
  axes: ScoringAxes,
): Promise<SavedHiddenDimensions> {
  return request<SavedHiddenDimensions>(
    `/api/admin/questions/${encodeURIComponent(questionId)}/hidden`,
    code,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ axes }),
    },
  );
}
export interface SavedQuestionMatrix {
  ok: boolean;
  record: {
    question_id: string;
    options: Array<{
      answer_id: string;
      answer_text: string;
      scoring: ScoringVector;
    }>;
  };
  errors: RuleFinding[];
  warnings: RuleFinding[];
}
export function saveQuestionScoringMatrix(
  code: string,
  questionId: string,
  options: Record<string, ScoringAxes>,
): Promise<SavedQuestionMatrix> {
  return request<SavedQuestionMatrix>(
    `/api/admin/questions/${encodeURIComponent(questionId)}/scoring`,
    code,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ options }),
    },
  );
}
