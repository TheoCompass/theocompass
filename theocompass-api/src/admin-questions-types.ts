export type AxisScores = Record<string, number | null>;
export interface QuestionRow {
  id: string;
  category_code: string | null;
  priority_score: number | null;
  full_text: string | null;
  include_quick: number | null;
  display_order_quick: number | null;
  include_standard: number | null;
  display_order_standard: number | null;
  include_deep: number | null;
  display_order_deep: number | null;
}
export interface OptionRow {
  id: string;
  question_id: string;
  answer_text: string | null;
  theological_label: string | null;
  description: string | null;
}
export interface OptionWithScoring extends OptionRow {
  scoring: AxisScores | null;
}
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
export interface SubmittedOption {
  id: string;
  answer_text: string;
  theological_label: string;
  description: string | null;
}
export interface MergedOption {
  id: string;
  answer_text: string;
  theological_label: string;
  description: string | null;
  scoring: AxisScores | null;
}
export interface ImportedOption extends SubmittedOption {
  axes: Record<string, unknown> | null;
  values: AxisScores | null;
}
export interface ImportedMergedOption extends MergedOption {
  axes: Record<string, unknown> | null;
  values: AxisScores | null;
}
export interface QuestionRecord {
  id: string;
  category_code: string | null;
  priority_score: number | string | null;
  full_text: string | null;
  include_quick: unknown;
  display_order_quick: number | null;
  include_standard: unknown;
  display_order_standard: number | null;
  include_deep: unknown;
  display_order_deep: number | null;
  options: Array<{
    id: string;
    answer_text: string | null;
    theological_label: string | null;
    description: string | null;
    scoring: AxisScores | null;
  }>;
}
export interface QuestionPayload {
  id: string;
  category_code: string | null;
  full_text: string;
  priority_score: number | null;
  modes: { quick: boolean; standard: boolean; deep: boolean };
  display_order: { quick: number | null; standard: number | null; deep: number | null };
  options: Array<{
    id: string;
    answer_text: string;
    theological_label: string;
    description: string;
    scoring: AxisScores | null;
  }>;
  option_count: number;
  scored_count: number;
  validation: ValidationSummary;
}
export interface QuestionFields {
  category_code: string;
  priority_score: number | string | null;
  full_text: string;
  include_quick: unknown;
  display_order_quick: number | null;
  include_standard: unknown;
  display_order_standard: number | null;
  include_deep: unknown;
  display_order_deep: number | null;
}
export type QuestionUpsertRow = Omit<QuestionFields, "category_code" | "full_text"> & {
  id: string;
  category_code: string | null;
  full_text: string | null;
};
export interface QuestionImportDiff {
  denomination_id: null;
  question_id: string;
  field: string;
  before: string | number | null;
  after: string | number | null;
}
