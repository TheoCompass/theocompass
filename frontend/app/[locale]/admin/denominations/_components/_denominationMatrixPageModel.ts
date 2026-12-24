import type { MatrixFilter, MatrixFilterMode } from "../_api";
export interface ParamsLike {
  get(name: string): string | null;
}
export const FIELD_INPUT = "field w-full bg-paper px-3 py-2 text-control text-ink";
export const FIELD_LABEL = "meta block";
export const MODES: Array<{ value: MatrixFilterMode; label: string }> = [
  { value: "quick", label: "Quick" },
  { value: "standard", label: "Standard" },
  { value: "deep", label: "Deep" },
  { value: "all", label: "All" },
];
export function filterFromParams(params: ParamsLike, denomination: string): MatrixFilter {
  const mode = params.get("mode");
  return {
    mode: mode === "standard" || mode === "deep" || mode === "all" ? mode : "quick",
    category: (params.get("category") ?? "").toUpperCase(),
    qtext: params.get("qtext") ?? "",
    active: params.get("active") !== "0",
    family: params.get("family") ?? "",
    name: params.get("q") ?? "",
    denomination: params.get("denomination") ?? denomination,
  };
}
export function sameFilter(left: MatrixFilter, right: MatrixFilter): boolean {
  return (
    left.mode === right.mode &&
    left.category === right.category &&
    left.qtext === right.qtext &&
    left.active === right.active &&
    left.family === right.family &&
    left.name === right.name &&
    left.denomination === right.denomination
  );
}
export function filterSearchParams(
  current: URLSearchParams,
  next: MatrixFilter,
): URLSearchParams {
  const params = new URLSearchParams(current.toString());
  params.set("mode", next.mode);
  params.set("active", next.active ? "1" : "0");
  if (next.category !== "") params.set("category", next.category);
  else params.delete("category");
  if (next.qtext !== "") params.set("qtext", next.qtext);
  else params.delete("qtext");
  if (next.family !== "") params.set("family", next.family);
  else params.delete("family");
  if (next.name !== "") params.set("q", next.name);
  else params.delete("q");
  if (next.denomination !== "") params.set("denomination", next.denomination);
  else params.delete("denomination");
  return params;
}
export function saveMessageOf(updated: number, warnings: number): string {
  return (
    "Saved " +
    updated +
    (updated === 1 ? " cell." : " cells.") +
    (warnings > 0 ? " " + warnings + " unmatched cell(s) were left alone." : "")
  );
}
