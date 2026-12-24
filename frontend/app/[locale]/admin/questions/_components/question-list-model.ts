import type { SortDir } from "../../_components/_SortHeader";
import type { QuestionFilter, QuestionSummary } from "../_api";
export const PAGE_SIZE = 20;
export const FILTERS: Array<{ value: QuestionFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "quick", label: "Quick" },
  { value: "standard", label: "Standard" },
  { value: "deep", label: "Deep" },
  { value: "needs-scoring", label: "Needs scoring" },
  { value: "missing-options", label: "Missing options" },
  { value: "errors", label: "Errors" },
];
export const FILTER_KEYS = [
  "qid",
  "q",
  "category",
  "priority",
  "modes",
  "options",
  "scoring",
  "validation",
] as const;
export type ColumnKey = (typeof FILTER_KEYS)[number];
const CHIP_LABELS: Record<ColumnKey, string> = {
  qid: "Id",
  q: "Question",
  category: "Category",
  priority: "Priority",
  modes: "Modes",
  options: "Options",
  scoring: "Scoring",
  validation: "Validation",
};
const CHIP_VALUES: Partial<Record<ColumnKey, Record<string, string>>> = {
  modes: { quick: "Quick", standard: "Standard", deep: "Deep" },
  options: { none: "None", some: "1 or more" },
  scoring: { complete: "Complete", incomplete: "Incomplete", unscored: "Unscored" },
  validation: { errors: "Errors", warnings: "Warnings", clean: "Clean" },
};
export const TABLE_COLUMNS: Array<{ label: string; column: string; align?: "right" }> = [
  { label: "Id", column: "qid" },
  { label: "Category", column: "category" },
  { label: "Question", column: "q" },
  { label: "Priority", column: "priority", align: "right" },
  { label: "Modes", column: "modes" },
  { label: "Options", column: "options", align: "right" },
  { label: "Scoring", column: "scoring" },
  { label: "Validation", column: "validation" },
];
export function parsePreset(value: string | null): QuestionFilter {
  return FILTERS.some((option) => option.value === value)
    ? (value as QuestionFilter)
    : "all";
}
export function parseSort(value: string): ColumnKey {
  return FILTER_KEYS.includes(value as ColumnKey) ? (value as ColumnKey) : "category";
}
export function matchesColumnFilters(row: QuestionSummary, filters: Record<ColumnKey, string>) {
  const id = filters.qid.toLowerCase();
  if (id !== "" && !row.id.toLowerCase().includes(id)) return false;
  const text = filters.q.toLowerCase();
  if (text !== "" && !row.full_text.toLowerCase().includes(text)) return false;
  if (filters.category !== "" && row.category_code !== filters.category) return false;
  if (filters.priority !== "") {
    const floor = Number(filters.priority);
    if (Number.isFinite(floor) && (row.priority_score === null || row.priority_score < floor)) {
      return false;
    }
  }
  if (filters.modes !== "" && !row.modes[filters.modes as "quick" | "standard" | "deep"]) {
    return false;
  }
  if (filters.options === "none" && row.option_count !== 0) return false;
  if (filters.options === "some" && row.option_count === 0) return false;
  const scoring = filters.scoring;
  if (scoring === "complete" && !(row.option_count > 0 && row.scored_count >= row.option_count)) {
    return false;
  }
  if (
    scoring === "incomplete" &&
    !(row.option_count > 0 && row.scored_count > 0 && row.scored_count < row.option_count)
  ) {
    return false;
  }
  if (scoring === "unscored" && row.scored_count !== 0) return false;
  if (filters.validation === "errors" && row.validation.error_count === 0) return false;
  if (
    filters.validation === "warnings" &&
    (row.validation.warning_count === 0 || row.validation.error_count > 0)
  ) {
    return false;
  }
  if (
    filters.validation === "clean" &&
    (row.validation.error_count > 0 || row.validation.warning_count > 0)
  ) {
    return false;
  }
  return true;
}
export function chipsOf(columnFilters: Record<ColumnKey, string>) {
  return FILTER_KEYS.filter((key) => columnFilters[key] !== "").map((key) => ({
    key,
    label: CHIP_LABELS[key],
    value: CHIP_VALUES[key]?.[columnFilters[key]] ?? columnFilters[key],
  }));
}
type SortValue = string | number | null;
function sortValue(row: QuestionSummary, key: ColumnKey): SortValue {
  switch (key) {
    case "qid":
      return row.id;
    case "q":
      return row.full_text;
    case "category":
      return row.category_code;
    case "priority":
      return row.priority_score;
    case "modes":
      return (row.modes.quick ? 1 : 0) + (row.modes.standard ? 2 : 0) + (row.modes.deep ? 4 : 0);
    case "options":
      return row.option_count;
    case "scoring":
      return row.option_count === 0 ? -1 : row.scored_count / row.option_count;
    case "validation":
      return row.validation.error_count * 100 + row.validation.warning_count;
  }
}
function compareRows(a: QuestionSummary, b: QuestionSummary, key: ColumnKey, dir: SortDir) {
  const left = sortValue(a, key);
  const right = sortValue(b, key);
  if (left === null || right === null) {
    if (left === null && right === null) return a.id.localeCompare(b.id);
    return left === null ? 1 : -1;
  }
  if (typeof left === "number" && typeof right === "number") {
    if (left === right) return a.id.localeCompare(b.id);
    return dir === "asc" ? left - right : right - left;
  }
  const leftText = String(left);
  const rightText = String(right);
  if (leftText === "" && rightText !== "") return 1;
  if (rightText === "" && leftText !== "") return -1;
  if (leftText !== rightText) {
    const compared = leftText.localeCompare(rightText, undefined, {
      numeric: true,
      sensitivity: "base",
    });
    if (compared !== 0) return dir === "asc" ? compared : -compared;
  }
  return a.id.localeCompare(b.id);
}
export function viewRows(
  list: QuestionSummary[],
  columnFilters: Record<ColumnKey, string>,
  sort: ColumnKey,
  dir: SortDir,
  rawPage: number,
) {
  const visibleRows = list.filter((row) => matchesColumnFilters(row, columnFilters));
  const sortedRows = [...visibleRows].sort((a, b) => compareRows(a, b, sort, dir));
  const pageCount = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number.isFinite(rawPage) ? rawPage : 1), pageCount);
  const pageRows = sortedRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return { visibleRows, sortedRows, page, pageRows };
}
