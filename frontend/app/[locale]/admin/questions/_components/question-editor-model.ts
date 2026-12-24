import { AXIS_KEYS } from "../../../../../../shared/rules/index.js";
import type { QuestionRecordView, RuleFinding } from "../_api";
export interface DraftFields {
  full_text: string;
  category_code: string;
  priority_score: string;
  include_quick: boolean;
  include_standard: boolean;
  include_deep: boolean;
  display_order_quick: string;
  display_order_standard: string;
  display_order_deep: string;
}
export interface OptionDraft {
  key: string;
  id: string;
  answer_text: string;
  theological_label: string;
  description: string;
  scoring: Record<string, number | null> | null;
}
export function fieldsFrom(record: QuestionRecordView | null): DraftFields {
  if (record === null) {
    return {
      full_text: "",
      category_code: "",
      priority_score: "",
      include_quick: true,
      include_standard: false,
      include_deep: false,
      display_order_quick: "",
      display_order_standard: "",
      display_order_deep: "",
    };
  }
  return {
    full_text: record.full_text,
    category_code: record.category_code,
    priority_score: record.priority_score === null ? "" : String(record.priority_score),
    include_quick: record.modes.quick,
    include_standard: record.modes.standard,
    include_deep: record.modes.deep,
    display_order_quick:
      record.display_order.quick === null ? "" : String(record.display_order.quick),
    display_order_standard:
      record.display_order.standard === null ? "" : String(record.display_order.standard),
    display_order_deep:
      record.display_order.deep === null ? "" : String(record.display_order.deep),
  };
}
export function optionsFrom(record: QuestionRecordView | null): OptionDraft[] {
  if (record === null) return [];
  return record.options.map((option) => ({
    key: option.id,
    id: option.id,
    answer_text: option.answer_text,
    theological_label: option.theological_label,
    description: option.description,
    scoring: option.scoring,
  }));
}
export function snapshotOf(fields: DraftFields, options: OptionDraft[]): string {
  return JSON.stringify({
    fields,
    options: options.map((option) => ({
      key: option.key,
      id: option.id,
      answer_text: option.answer_text,
      theological_label: option.theological_label,
      description: option.description,
    })),
  });
}
export function orderValue(value: string): number | null {
  if (value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
const AXIS_COLUMN_SET = new Set<string>(AXIS_KEYS);
const MODE_FIELD_IDS: Record<string, string> = {
  include_quick: "field-mode-quick",
  include_standard: "field-mode-standard",
  include_deep: "field-mode-deep",
};
export function focusFinding(finding: RuleFinding, options: OptionDraft[]): void {
  const { column, row } = finding;
  let id: string | null = null;
  if (column === "full_text") id = "field-full-text";
  else if (column === "category_code") id = "field-category";
  else if (column === "priority_score") id = "field-priority";
  else if (column === "display_order_quick") id = "field-order-quick";
  else if (column === "display_order_standard") id = "field-order-standard";
  else if (column === "display_order_deep") id = "field-order-deep";
  else if (MODE_FIELD_IDS[column] !== undefined) id = MODE_FIELD_IDS[column];
  else if (column === "options") id = "options-heading";
  else if (column === "answer_text" || column === "theological_label") {
    const option = options[row - 2];
    id =
      option === undefined
        ? "options-heading"
        : (column === "answer_text" ? "option-text-" : "option-label-") + option.key;
  } else if (column === "answer_scoring" || AXIS_COLUMN_SET.has(column)) {
    id = "option-scoring-section";
  }
  if (id === null) return;
  const target = document.getElementById(id);
  if (target === null) return;
  target.scrollIntoView({ block: "center" });
  target.focus({ preventScroll: true });
}
