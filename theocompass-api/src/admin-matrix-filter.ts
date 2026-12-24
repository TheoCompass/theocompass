import { isActive } from "../../shared/rules/index.js";
import { trimmed } from "./admin-matrix-util";
import { MODES, type MatrixFilter, type MatrixMode, type MatrixQuestionRow, type DenominationRow } from "./admin-matrix-types";
function firstString(params: URLSearchParams, names: string[]): string {
  for (const name of names) {
    const value = params.get(name);
    if (value !== null && value.trim() !== "") return value.trim();
  }
  return "";
}
function flagValue(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null || String(value).trim() === "") return fallback;
  const flag = String(value).trim().toLowerCase();
  if (flag === "all" || flag === "any") return false;
  return flag === "1" || flag === "true" || flag === "yes" || flag === "active";
}
export function parseMatrixFilter(
  source: URLSearchParams | Record<string, unknown> | undefined,
): { filter: MatrixFilter; error: string | null } {
  const get = (names: string[]): string => {
    if (source === undefined) return "";
    if (source instanceof URLSearchParams) return firstString(source, names);
    for (const name of names) {
      const value = source[name];
      if (value !== undefined && value !== null && String(value).trim() !== "") {
        return String(value).trim();
      }
    }
    return "";
  };
  const rawMode = get(["mode"]).toLowerCase() || "quick";
  const mode = (MODES as readonly string[]).includes(rawMode) ? (rawMode as MatrixMode) : null;
  if (mode === null) return { filter: {} as MatrixFilter, error: `Unknown mode ${JSON.stringify(rawMode)}.` };
  const rawActive = get(["active"]);
  const filter: MatrixFilter = {
    mode,
    category: get(["category"]).toUpperCase(),
    qtext: get(["qtext", "qq", "question"]),
    active: flagValue(rawActive === "" ? undefined : rawActive, true),
    family: get(["family"]),
    name: get(["q", "name"]),
    denomination: get(["denomination", "denomination_id"]),
  };
  return { filter, error: null };
}
export function denominationMatchesRow(row: DenominationRow, filter: MatrixFilter): boolean {
  if (filter.denomination !== "" && row.id !== filter.denomination) return false;
  if (filter.active && !isActive(row.is_active)) return false;
  if (filter.family !== "" && trimmed(row.family).toLowerCase() !== filter.family.toLowerCase()) {
    return false;
  }
  if (filter.name !== "" && !trimmed(row.name).toLowerCase().includes(filter.name.toLowerCase())) {
    return false;
  }
  return true;
}
export function questionMatchesColumn(question: MatrixQuestionRow, filter: MatrixFilter): boolean {
  if (filter.mode !== "all") {
    const column = `include_${filter.mode}` as "include_quick" | "include_standard" | "include_deep";
    if (question[column] !== 1) return false;
  }
  if (filter.category !== "" && trimmed(question.category_code).toUpperCase() !== filter.category) {
    return false;
  }
  if (
    filter.qtext !== "" &&
    !trimmed(question.full_text).toLowerCase().includes(filter.qtext.toLowerCase())
  ) {
    return false;
  }
  return true;
}
function columnOrder(question: MatrixQuestionRow, mode: MatrixMode): number {
  if (mode === "all") return Number.MAX_SAFE_INTEGER;
  const key = `display_order_${mode}` as
    | "display_order_quick"
    | "display_order_standard"
    | "display_order_deep";
  const order = question[key];
  return typeof order === "number" ? order : Number.MAX_SAFE_INTEGER;
}
export function sortedColumns(questions: MatrixQuestionRow[], mode: MatrixMode): MatrixQuestionRow[] {
  return [...questions].sort((left, right) => {
    const order = columnOrder(left, mode) - columnOrder(right, mode);
    if (order !== 0) return order;
    return left.id.localeCompare(right.id);
  });
}
