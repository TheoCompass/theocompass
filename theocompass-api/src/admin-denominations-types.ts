export interface QuestionRow {
  id: string;
  category_code: string | null;
  full_text: string | null;
  include_quick: number | null;
  include_standard: number | null;
  include_deep: number | null;
  display_order_quick: number | null;
  display_order_standard: number | null;
  display_order_deep: number | null;
}
export interface OptionRow {
  id: string;
  question_id: string;
  answer_text: string | null;
  theological_label: string | null;
  description: string | null;
}
export interface DenominationRow {
  id: string;
  name: string | null;
  family: string | null;
  founded_year: string | null;
  region_origin: string | null;
  description: string | null;
  is_active: number | null;
  est_members_global: number | null;
  updated_at?: string | null;
}
export interface StoredAnswer {
  denomination_id: string;
  question_id: string;
  certainty: string | null;
  tolerance: string | null;
}
export interface AnswerRecord {
  question_id: string;
  parts: string[];
  answer_text: string;
  certainty: string;
  tolerance: string;
  option_ids: string[];
}
export interface DenominationError {
  row: number;
  column: string;
  rule: string;
  message: string;
}
export interface ValidationContext {
  questions: Array<{ id: string }>;
  optionsByQuestion: Map<string, string[]>;
  families: Set<string>;
}
export interface ReferenceData {
  questions: QuestionRow[];
  optionsByQuestion: Map<string, OptionRow[]>;
  answerTextsByQuestion: Map<string, string[]>;
  families: Set<string>;
  scoring: Map<string, Record<string, number | null>> | null;
  quickTotal: number;
  standardTotal: number;
  deepTotal: number;
  hasUpdatedAt: boolean;
  hasSelectionIds: boolean;
}
export interface ValidationSummary {
  ok: boolean;
  error_count: number;
  first_error: string | null;
}
export interface PendingAnswer {
  question_id: string;
  answer_text: string;
  certainty: string;
  tolerance: string;
  option_ids: string[];
}
export interface ResolvedAnswer {
  question_id: string;
  answer_text: string;
  certainty: string;
  tolerance: string;
  option_ids: string[];
}
export interface DenominationRecord {
  id: string;
  name: string;
  family: string;
  is_active: boolean;
  founded_year: string | null;
  region_origin: string | null;
  description: string | null;
  est_members_global: number | null;
  answers: ResolvedAnswer[];
}
export interface ImportDiffEntry {
  denomination_id: string;
  question_id: string | null;
  field: string;
  before: string | number | null;
  after: string | number | null;
}
