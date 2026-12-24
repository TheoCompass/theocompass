import type { Label } from '../../../../lib/api-types';
import {
  QUIZ_CATEGORY_LABELS,
  QUIZ_CATEGORY_SHORT_LABELS,
  TIER_DESCRIPTIONS,
  TIER_LABELS,
} from '../_constants';
export type LabelCloudViewMode = "importance" | "category";
export function labelText(value: Label | Label["label"] | null | undefined): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  return labelText(value.label);
}
export function uniqueLabels(userLabels: Label[] | null | undefined): Label[] {
  if (!userLabels || userLabels.length === 0) return [];
  const map = new Map<string, Label>();
  for (const labelObj of userLabels) {
    const labelKey = labelText(labelObj.label);
    if (!labelKey) continue;
    const existing = map.get(labelKey);
    const shouldReplace =
      !existing ||
      labelObj.certainty > existing.certainty ||
      (labelObj.certainty === existing.certainty && Boolean(labelObj.desc) && !existing.desc);
    if (shouldReplace) map.set(labelKey, labelObj);
  }
  return Array.from(map.values());
}
export const CATEGORY_SORT_ORDER = [
  "GOD", "CHR", "SCR", "SAL", "SAC", "WOR", "ESC", "ETH", "MET", "GEN",
];
export const IMPORTANCE_ORDER = [0, 1, 2, 3, 4];
export const VIEW_MODES: { id: LabelCloudViewMode; label: string }[] = [
  { id: "importance", label: "By importance" },
  { id: "category", label: "By topic" },
];
export interface ImportanceGroup {
  tolerance: number;
  title: string;
  labels: Label[];
}
export interface CategoryGroup {
  id: string;
  title: string;
  shortTitle: string;
  labels: Label[];
}
const sortIndex = (index: number) => (index === -1 ? 999 : index);
export function filterLabels(
  all: Label[],
  searchQuery: string,
  activeCategories: Set<string>,
): Label[] {
  return all.filter(labelObj => {
    const text = labelText(labelObj.label);
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchesSearch = text.toLowerCase().includes(q) ||
        (labelObj.desc && labelObj.desc.toLowerCase().includes(q));
      if (!matchesSearch) return false;
    }
    if (activeCategories.size > 0 && !activeCategories.has(labelObj.category || "GEN")) {
      return false;
    }
    return true;
  });
}
export function buildImportanceGroups(filteredLabels: Label[]): ImportanceGroup[] {
  const tierLabels = TIER_LABELS;
  return IMPORTANCE_ORDER.map(tol => ({
    tolerance: tol,
    title: tierLabels[tol],
    labels: filteredLabels
      .filter(l => l.tolerance === tol)
      .sort((a, b) => (b.certainty - a.certainty) || labelText(a.label).localeCompare(labelText(b.label)))
  }));
}
export function buildCategoryGroups(filteredLabels: Label[]): CategoryGroup[] {
  const groups: Record<string, Label[]> = {};
  filteredLabels.forEach(labelObj => {
    const catKey = labelObj.category || "GEN";
    if (!groups[catKey]) groups[catKey] = [];
    groups[catKey].push(labelObj);
  });
  return Object.entries(groups)
    .map(([cat, labels]) => ({
      id: cat,
      title: QUIZ_CATEGORY_LABELS[cat] || cat,
      shortTitle: QUIZ_CATEGORY_SHORT_LABELS[cat] || cat,
      labels: labels.sort((a, b) =>
        ((a.tolerance ?? 2) - (b.tolerance ?? 2)) ||
        (b.certainty - a.certainty) ||
        labelText(a.label).localeCompare(labelText(b.label))
      )
    }))
    .sort((a, b) =>
      sortIndex(CATEGORY_SORT_ORDER.indexOf(a.id)) - sortIndex(CATEGORY_SORT_ORDER.indexOf(b.id))
    );
}
export function availableCategories(labelMap: Map<string, Label>): string[] {
  const cats = new Set<string>();
  labelMap.forEach(labelObj => cats.add(labelObj.category || "GEN"));
  return Array.from(cats).sort((a, b) =>
    sortIndex(CATEGORY_SORT_ORDER.indexOf(a)) - sortIndex(CATEGORY_SORT_ORDER.indexOf(b))
  );
}
export const toleranceDescription = (tolerance: number) => TIER_DESCRIPTIONS[tolerance];
