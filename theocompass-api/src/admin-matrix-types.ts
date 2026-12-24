import type { SelectionRow } from "./selected-options";
export const MODES = ["quick", "standard", "deep", "all"] as const;
export type MatrixMode = (typeof MODES)[number];
export interface DenominationRow {
  id: string;
  name: string | null;
  family: string | null;
  is_active: number | null;
}
export interface MatrixQuestionRow {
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
}
export interface AnswerRow {
  denomination_id: string;
  question_id: string;
  certainty: string | null;
  tolerance: string | null;
}
export interface MatrixFilter {
  mode: MatrixMode;
  category: string;
  qtext: string;
  active: boolean;
  family: string;
  name: string;
  denomination: string;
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
export interface MatrixContext {
  denominations: DenominationRow[];
  questions: MatrixQuestionRow[];
  optionsByQuestion: Map<string, OptionRow[]>;
  answerByCell: Map<string, AnswerRow>;
  selectionsByCell: Map<string, SelectionRow[]>;
  withIds: boolean;
}
