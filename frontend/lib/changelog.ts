export { ENTRIES, GENERATED_AT } from "./changelog.generated";
import { formatMonthYear } from "./site";
export interface ChangelogTaskRef {
  id: string;
  label: string;
  name: string;
}
export interface LatestCommit {
  short: string;
  date: string;
  subject: string;
}
export interface ChangelogEntry {
  sha: string;
  short: string;
  date: string;
  type: string;
  scope: string | null;
  subject: string;
  lead: string;
  tasks: ChangelogTaskRef[];
  merge: boolean;
  housekeeping: boolean;
  url: string;
}
export interface ChangelogTypeMeta {
  label: string;
  chip: string;
}
export const CHANGELOG_TYPE_META: Record<string, ChangelogTypeMeta> = {
  feat: { label: "Added", chip: "bg-punch-50 text-punch-ink" },
  fix: { label: "Fixed", chip: "bg-cerulean-50 text-cerulean-800" },
  perf: { label: "Faster", chip: "bg-tier-1-soft text-ink-soft" },
  docs: { label: "Docs", chip: "bg-tier-1-soft text-ink-soft" },
  refactor: { label: "Refactor", chip: "bg-muted-soft text-ink-muted" },
  merge: { label: "Merged", chip: "bg-muted-soft text-ink-muted" },
  chore: { label: "Housekeeping", chip: "bg-muted-soft text-ink-muted" },
  ci: { label: "Housekeeping", chip: "bg-muted-soft text-ink-muted" },
  build: { label: "Housekeeping", chip: "bg-muted-soft text-ink-muted" },
};
export const CHANGELOG_TYPE_FALLBACK: ChangelogTypeMeta = {
  label: "Change",
  chip: "bg-muted-soft text-ink-muted",
};
export function changelogTypeMeta(type: string): ChangelogTypeMeta {
  return CHANGELOG_TYPE_META[type] ?? CHANGELOG_TYPE_FALLBACK;
}
export interface ChangelogMonth {
  key: string;
  label: string;
  entries: ChangelogEntry[];
}
export function groupByMonth(entries: ChangelogEntry[]): ChangelogMonth[] {
  const months: ChangelogMonth[] = [];
  for (const entry of entries) {
    const key = entry.date.slice(0, 7);
    const current = months[months.length - 1];
    if (current && current.key === key) {
      current.entries.push(entry);
      continue;
    }
    months.push({ key, label: formatMonthYear(entry.date), entries: [entry] });
  }
  return months;
}
export function splitSections(entries: ChangelogEntry[]): {
  product: ChangelogEntry[];
  housekeeping: ChangelogEntry[];
} {
  return {
    product: entries.filter((entry) => !entry.housekeeping),
    housekeeping: entries.filter((entry) => entry.housekeeping),
  };
}
