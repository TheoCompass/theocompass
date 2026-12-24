import type { PublicDenominationSummary } from "./_api";
export const PAGE_SIZE = 36;
export type SortKey = "name" | "name-desc" | "oldest" | "newest";
export type StatusKey = "all" | "active" | "historic";
export const SORT_LABELS: Record<SortKey, string> = {
  name: "Name A–Z",
  "name-desc": "Name Z–A",
  oldest: "Oldest first",
  newest: "Newest first",
};
export interface DirectoryListing {
  visible: PublicDenominationSummary[];
  pageRows: PublicDenominationSummary[];
  page: number;
  totalPages: number;
  pageNumbers: number[];
  start: number;
  pageSize: number;
  families: string[];
  activeFilters: boolean;
}
export interface DirectoryHrefState {
  query: string;
  family: string;
  status: StatusKey;
  sort: SortKey;
  fromResults: boolean;
  compact: boolean;
  page: number;
}
export function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}
export function asSort(value: string): SortKey {
  return value === "name-desc" || value === "oldest" || value === "newest" ? value : "name";
}
export function founded(denomination: PublicDenominationSummary): number | null {
  const raw = denomination.founded_year;
  if (raw === null || raw === undefined) return null;
  const text = String(raw);
  const century = text.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/i);
  if (century !== null) return (Number(century[1]) - 1) * 100 + 50;
  const match = text.match(/\d{1,4}/);
  if (match === null) return null;
  const year = Number(match[0]);
  return Number.isFinite(year) ? year : null;
}
export function sortRows(rows: PublicDenominationSummary[], sort: SortKey): PublicDenominationSummary[] {
  return [...rows].sort((a, b) => {
    if (sort === "oldest" || sort === "newest") {
      const ay = founded(a);
      const by = founded(b);
      if (ay === null && by === null) return a.name.localeCompare(b.name);
      if (ay === null) return 1;
      if (by === null) return -1;
      return sort === "oldest" ? ay - by : by - ay;
    }
    return sort === "name-desc" ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name);
  });
}
export function metaLine(denomination: PublicDenominationSummary): string {
  const parts: string[] = [];
  if (denomination.region_origin) parts.push(denomination.region_origin);
  const year = founded(denomination);
  if (year !== null) parts.push(`Founded ${year}`);
  return parts.join(" · ");
}
export function resolveStatus(params: Record<string, string | string[] | undefined>): StatusKey {
  const statusParam = first(params.status);
  if (statusParam === "active" || statusParam === "historic" || statusParam === "all") return statusParam;
  return first(params.historic) === "1" ? "historic" : "all";
}
export function buildDirectoryListing(
  all: PublicDenominationSummary[],
  query: string,
  family: string,
  status: StatusKey,
  sort: SortKey,
  compact: boolean,
  rawPage: string,
): DirectoryListing {
  const pageSize = compact ? 18 : PAGE_SIZE;
  const needle = query.toLowerCase();
  const matching = all
    .filter((denomination) => needle === "" || denomination.name.toLowerCase().includes(needle))
    .filter((denomination) => {
      if (status === "active") return denomination.is_active === 1;
      if (status === "historic") return denomination.is_active === 0;
      return true;
    });
  const visible = sortRows(family === "" ? matching : matching.filter((denomination) => denomination.family === family), sort);
  const families = Array.from(new Set(all.map((denomination) => denomination.family).filter((name) => name !== ""))).sort((a, b) => a.localeCompare(b));
  if (family !== "" && !families.includes(family)) families.unshift(family);
  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const requestedPage = Number.parseInt(rawPage, 10);
  const page = Number.isFinite(requestedPage) ? Math.min(Math.max(requestedPage, 1), totalPages) : 1;
  const start = (page - 1) * pageSize;
  let numberStart = Math.max(1, page - 3);
  const numberEnd = Math.min(totalPages, numberStart + 6);
  numberStart = Math.max(1, numberEnd - 6);
  const pageNumbers: number[] = [];
  for (let n = numberStart; n <= numberEnd; n += 1) pageNumbers.push(n);
  return {
    visible,
    pageRows: visible.slice(start, start + pageSize),
    page,
    totalPages,
    pageNumbers,
    start,
    pageSize,
    families,
    activeFilters: query !== "" || family !== "" || status !== "all" || sort !== "name",
  };
}
export function buildDirectoryHref(state: DirectoryHrefState, overrides: Record<string, string | null> = {}): string {
  const values: Record<string, string> = {
    q: state.query,
    family: state.family,
    status: state.status === "all" ? "" : state.status,
    sort: state.sort === "name" ? "" : state.sort,
    from: state.fromResults ? "results" : "",
    phone: state.compact ? "1" : "",
    page: state.page > 1 ? String(state.page) : "",
  };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === null) delete values[key];
    else values[key] = value;
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== "") search.set(key, value);
  }
  const suffix = search.toString();
  return suffix === "" ? "/denominations" : `/denominations?${suffix}`;
}
