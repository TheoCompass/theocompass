import type {
  FeedbackCounts,
  FeedbackFilter,
  FeedbackRow,
  FeedbackStatus,
} from "../../../../../lib/api";
export const QUEUE_LIMIT = 200;
export const FILTERS: Array<{ value: FeedbackFilter; label: string }> = [
  { value: "commented", label: "With a note" },
  { value: "new", label: "New" },
  { value: "reviewed", label: "Reviewed" },
  { value: "hidden", label: "Hidden" },
  { value: "all", label: "All" },
];
export const STATUSES: Array<{ value: FeedbackStatus; label: string }> = [
  { value: "new", label: "New" },
  { value: "reviewed", label: "Reviewed" },
  { value: "hidden", label: "Hidden" },
];
const ALLOWED_FILTERS: readonly FeedbackFilter[] = [
  "commented",
  "all",
  "new",
  "reviewed",
  "hidden",
];
export function parseQueueFilter(raw: string | null): FeedbackFilter {
  return raw !== null && (ALLOWED_FILTERS as readonly string[]).includes(raw)
    ? (raw as FeedbackFilter)
    : "all";
}
export function countFor(filter: FeedbackFilter, counts: FeedbackCounts): number {
  if (filter === "commented") return counts.commented;
  if (filter === "all") return counts.new + counts.reviewed + counts.hidden;
  return counts[filter];
}
function stancePart(stance: FeedbackRow["fitStance"]): string | null {
  if (stance === "fit") return "match is about where they are";
  if (stance === "close") return "close, but not quite";
  if (stance === "off") return "not close to where they are";
  if (stance === "exploring") return "exploring, no church to compare against";
  return null;
}
function familyPart(rank: FeedbackRow["familyRank"]): string | null {
  if (rank === 0) return "no tradition fit";
  if (typeof rank === "number") return `tradition #${rank}`;
  return null;
}
function churchPart(pos: FeedbackRow["matchRankPos"]): string | null {
  if (pos === 0) return "none of the listed denominations were close";
  if (typeof pos === "number") return `nearest denomination #${pos} in the list`;
  return null;
}
export function matchLabel(row: FeedbackRow): string {
  const stance = stancePart(row.fitStance);
  const family = familyPart(row.familyRank);
  const church = churchPart(row.matchRankPos);
  const position = church && family ? `${church} (${family})` : church ?? family;
  if (stance && position) return `${stance}; ${position}`;
  if (stance) return stance;
  if (position) return position;
  if (row.accurate === true) return "#1 was the best match";
  if (row.accurate === false) return "no match fitted (stance and position not given)";
  return "skipped the match questions";
}
export function ratingMetricLabel(metric: FeedbackRow["ratingMetric"]): string {
  return metric === "experience" ? "quiz experience" : "match fit";
}
export function formatWhen(value: string | null): string {
  if (!value) return "no timestamp";
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? `${value.replace(" ", "T")}Z`
    : value;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
export function contextOf(row: FeedbackRow): string {
  return [
    row.mode ? row.mode : null,
    row.answeredCount === null ? null : `${row.answeredCount} answered`,
    row.appVersion ? `app ${row.appVersion}` : null,
    row.dataVersion ? `data ${row.dataVersion}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function statusNotice(row: FeedbackRow, status: FeedbackStatus): string {
  return status === "hidden"
    ? `Feedback ${row.id} is hidden. It no longer counts towards the published figures.`
    : `Feedback ${row.id} marked ${status}.`;
}
