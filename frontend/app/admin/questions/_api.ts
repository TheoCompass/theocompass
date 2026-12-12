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
  /**
   * The question's hidden-dimensions vector, canonical keys, `null` for N/A.
   * `null` when the row does not exist yet. Optional because the question
   * save (POST/PATCH) does not load it — only the GET does.
   */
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

/** One axis value on the wire: a weight, or the explicit `N/A` marker. */
export type ScoringAxisInput = number | string;

/** The 12 axis values a scoring PATCH carries, keyed the way the wire spells them. */
export type ScoringAxes = Record<string, ScoringAxisInput>;

/** 200 from PATCH .../options/:answerId/scoring. */
export interface SavedOptionScoring {
  ok: boolean;
  record: {
    answer_id: string;
    question_id: string;
    /** `null` only if the row could not be read back; canonical keys, null = N/A. */
    scoring: ScoringVector | null;
  };
  errors: RuleFinding[];
  warnings: RuleFinding[];
}

/** 200 from PATCH .../hidden. A first save creates the row. */
export interface SavedHiddenDimensions {
  ok: boolean;
  record: {
    question_id: string;
    /** Canonical keys, null = N/A; `null` when the question has no row. */
    hidden_dimensions: ScoringVector | null;
  };
  errors: RuleFinding[];
  warnings: RuleFinding[];
}

/**
 * PATCH /api/admin/questions/:id/options/:answerId/scoring.
 *
 * A 422 throws `RuleErrors` (the shared vector rule the worker ran), so the
 * editor can print the same findings it would have computed itself.
 */
export function saveOptionScoring(
  code: string,
  questionId: string,
  answerId: string,
  axes: ScoringAxes,
): Promise<SavedOptionScoring> {
  return request<SavedOptionScoring>(
    `/api/admin/questions/${encodeURIComponent(questionId)}/options/${encodeURIComponent(answerId)}/scoring`,
    code,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ axes }),
    },
  );
}

/**
 * PATCH /api/admin/questions/:id/hidden. Upserts the single hidden-dimensions
 * row — the editor's first save is what creates it.
 */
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

/**
 * The question's whole scoring matrix, saved in one request: one scoring
 * vector for every answer option. The worker validates all of them before
 * writing any, so a 422 leaves the stored matrix untouched.
 */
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

/**
 * PATCH /api/admin/questions/:id/scoring.
 *
 * Unlike the old per-option route this replaces the matrix for the whole
 * question: every option id must be present, or the worker answers 422.
 */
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
