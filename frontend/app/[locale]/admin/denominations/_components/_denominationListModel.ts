import type { DenominationFilter, DenominationSummary } from "../_api";
import type { SortDir } from "../../_components/_SortHeader";
export const PAGE_SIZE = 20;
export const FILTERS: Array<{ value: DenominationFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "errors", label: "Errors" },
  { value: "missing_quick", label: "Missing quick" },
];
export const FILTER_KEYS = [
  "did",
  "name",
  "family",
  "active",
  "answers",
  "quick",
  "validation",
] as const;
export type ColumnKey = (typeof FILTER_KEYS)[number];
export const CHIP_LABELS: Record<ColumnKey, string> = {
  did: "Id",
  name: "Name",
  family: "Family",
  active: "Active",
  answers: "Answers",
  quick: "Quick",
  validation: "Validation",
};
const CHIP_VALUES: Partial<Record<ColumnKey, Record<string, string>>> = {
  active: { active: "Active", historic: "Historic" },
  answers: { none: "None", some: "1 or more" },
  quick: { complete: "Complete", incomplete: "Incomplete", none: "None answered" },
  validation: { errors: "Errors", clean: "Clean" },
};
export function parsePreset(value: string | null): DenominationFilter {
  return FILTERS.some((option) => option.value === value)
    ? (value as DenominationFilter)
    : "all";
}
export function matchesColumnFilters(
  row: DenominationSummary,
  filters: Record<ColumnKey, string>,
): boolean {
  const id = filters.did.toLowerCase();
  if (id !== "" && !row.id.toLowerCase().includes(id)) return false;
  const name = filters.name.toLowerCase();
  if (name !== "" && !row.name.toLowerCase().includes(name)) return false;
  if (filters.family !== "" && row.family !== filters.family) return false;
  if (filters.active === "active" && !row.is_active) return false;
  if (filters.active === "historic" && row.is_active) return false;
  if (filters.answers === "none" && row.answer_count !== 0) return false;
  if (filters.answers === "some" && row.answer_count === 0) return false;
  if (filters.quick === "complete" && row.quick_answered < row.quick_total) return false;
  if (
    filters.quick === "incomplete" &&
    !(row.quick_total > 0 && row.quick_answered > 0 && row.quick_answered < row.quick_total)
  ) {
    return false;
  }
  if (filters.quick === "none" && row.quick_answered !== 0) return false;
  if (filters.validation === "errors" && row.validation.error_count === 0) return false;
  if (filters.validation === "clean" && row.validation.error_count > 0) return false;
  return true;
}
export function sortValue(row: DenominationSummary, key: ColumnKey): string | number {
  switch (key) {
    case "did":
      return row.id;
    case "name":
      return row.name === "" ? row.id : row.name;
    case "family":
      return row.family;
    case "active":
      return row.is_active ? 1 : 0;
    case "answers":
      return row.answer_count;
    case "quick":
      return row.quick_total === 0 ? -1 : row.quick_answered / row.quick_total;
    case "validation":
      return row.validation.error_count;
  }
}
export function compareRows(
  a: DenominationSummary,
  b: DenominationSummary,
  key: ColumnKey,
  dir: SortDir,
): number {
  const left = sortValue(a, key);
  const right = sortValue(b, key);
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
export function familiesOf(rows: DenominationSummary[]): string[] {
  return Array.from(new Set(rows.map((row) => row.family).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b),
  );
}
export function chipsOf(
  columnFilters: Record<ColumnKey, string>,
): Array<{ key: ColumnKey; label: string; value: string }> {
  return FILTER_KEYS.filter((key) => columnFilters[key] !== "").map((key) => ({
    key,
    label: CHIP_LABELS[key],
    value: CHIP_VALUES[key]?.[columnFilters[key]] ?? columnFilters[key],
  }));
}
export function displayName(row: DenominationSummary): string {
  return row.name === "" ? row.id : row.name;
}
export function detailHref(rowId: string, fromPath: string): string {
  return `/admin/denominations/${encodeURIComponent(rowId)}?from=${encodeURIComponent(fromPath)}`;
}
