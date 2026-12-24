import { QUIZ_CATEGORY_COLORS, QUIZ_CATEGORY_COLORS_DEFAULT, QUIZ_CATEGORY_LABELS, TIER_DESCRIPTIONS, TIER_LABELS } from "../../christian-denominations/_constants";
import type { PublicDenominationSummary, PublicSource, PublicStance } from "../_api";
export function categoryLabel(code: string): string {
  return QUIZ_CATEGORY_LABELS[code] ?? (code === "" ? "Other" : code);
}
export function categoryId(code: string): string {
  const slug = code.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `category-${slug === "" ? "other" : slug}`;
}
export interface StanceGroup {
  id: string;
  label: string;
  description: string;
  count: number;
  dot: string;
  stances: PublicStance[];
}
export function byImportance(a: PublicStance, b: PublicStance): number {
  const left = typeof a.importance === "number" ? a.importance : Number.POSITIVE_INFINITY;
  const right = typeof b.importance === "number" ? b.importance : Number.POSITIVE_INFINITY;
  if (left !== right) return left - right;
  if (a.category_code !== b.category_code) return a.category_code.localeCompare(b.category_code);
  return a.question_id.localeCompare(b.question_id);
}
export function groupByImportance(stances: PublicStance[]): StanceGroup[] {
  const bands: StanceGroup[] = TIER_LABELS.map((label, tier) => ({
    id: `importance-${tier}`, label, description: TIER_DESCRIPTIONS[tier], count: 0,
    dot: tier === 0 ? "bg-ink" : "bg-ink-muted", stances: [],
  }));
  const unrated: StanceGroup = {
    id: "importance-unrated", label: "Not rated", description: "No importance has been recorded for these answers yet.",
    count: 0, dot: "bg-ink-muted", stances: [],
  };
  for (const stance of [...stances].sort(byImportance)) {
    const tier = typeof stance.importance === "number" ? stance.importance : null;
    const group = tier !== null && bands[tier] ? bands[tier] : unrated;
    group.stances.push(stance);
    group.count += 1;
  }
  return [...bands, unrated].filter((group) => group.stances.length > 0);
}
export function groupByTopic(stances: PublicStance[]): StanceGroup[] {
  const order = Object.keys(QUIZ_CATEGORY_LABELS);
  const groups = new Map<string, StanceGroup>();
  for (const stance of [...stances].sort(byImportance)) {
    const code = stance.category_code;
    const tone = QUIZ_CATEGORY_COLORS[code] ?? QUIZ_CATEGORY_COLORS_DEFAULT;
    let group = groups.get(code);
    if (!group) {
      group = { id: categoryId(code), label: categoryLabel(code), description: "", count: 0, dot: tone.dot, stances: [] };
      groups.set(code, group);
    }
    group.stances.push(stance);
    group.count += 1;
  }
  return Array.from(groups.values()).sort((a, b) => {
    const left = order.indexOf(a.stances[0]?.category_code ?? "");
    const right = order.indexOf(b.stances[0]?.category_code ?? "");
    if (left === -1 && right === -1) return a.label.localeCompare(b.label);
    if (left === -1) return 1;
    if (right === -1) return -1;
    return left - right;
  });
}
export function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
const INLINE_RECORD_FIELDS = new Set(["family", "region_origin", "founded_year", "is_active"]);
export const RECORD_FIELD_LABELS: Record<string, string> = { name: "Name", description: "Description", est_members_global: "Members" };
export function otherRecordSources(recordSources: Record<string, PublicSource[]>): [string, PublicSource[]][] {
  return Object.entries(recordSources).filter(([field, list]) => !INLINE_RECORD_FIELDS.has(field) && list.length > 0);
}
export function selectSiblings(all: PublicDenominationSummary[], id: string): { previous: PublicDenominationSummary | null; next: PublicDenominationSummary | null } {
  const siblings = all.filter((row) => row.is_active === 1).sort((a, b) => a.name.localeCompare(b.name));
  const index = siblings.findIndex((row) => row.id === id);
  return {
    previous: index > 0 ? siblings[index - 1] : null,
    next: index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : null,
  };
}
