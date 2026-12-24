import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./changelog-commits.mjs";
export const STATE_FILE = join(ROOT, "data", "reddit_digest.json");
export const OUT_DIR = join(ROOT, "output");
const SITE = "https://theocompass.com";
export const SUBREDDIT = "TheoCompass";
export const DAY = 86_400_000;
const MAX_BULLETS = 5;
const MAX_ALSO = 4;
const NOT_A_POST = new Set(["docs", "refactor", "merge", "test", "style"]);
const SCOPE_LABELS = {
  quiz: "The quiz itself",
  feedback: "Feedback",
  labels: "Labels and wording",
  copy: "Wording",
  stats: "Collective results",
  ux: "Interface",
  a11y: "Accessibility",
  export: "Exports",
  api: "The backend",
  roadmap: "The roadmap",
  seo: "Discoverability",
  perf: "Speed",
  data: "The data",
  denom: "The denominations",
};
const QUESTIONS = [
  "Curious where it puts you? Take the quiz and tell me in the comments if the match is wrong — that is the feedback I act on most.",
  "If a tradition is missing, or one is described unfairly, say so below; corrections ship in the next build.",
  "What should I work on next? The roadmap is public — theocompass.com/roadmap — and the comments are the best vote I have.",
];
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
function formatDay(iso) {
  const date = new Date(iso);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}
export function formatFullDay(iso) {
  const date = new Date(iso);
  return `${formatDay(iso)} ${date.getUTCFullYear()}`;
}
function monthKey(iso) {
  const date = new Date(iso);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}
function isoWeek(iso) {
  const date = new Date(iso);
  const target = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
  const day = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(target.getUTCFullYear(), 0, 1);
  return Math.ceil(((target - yearStart) / DAY + 1) / 7);
}
export function sentence(subject) {
  const text = String(subject ?? "").trim().replace(/\.$/, "");
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}
function scopeLabel(scope) {
  if (!scope) return "Elsewhere";
  const known = SCOPE_LABELS[scope.toLowerCase()];
  if (known) return known;
  const words = scope.replace(/[-_]/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
export function log(message) {
  console.log(message);
}
function usage() {
  console.log(`Draft the weekly r/${SUBREDDIT} post from the changelog.

  node scripts/reddit_digest.mjs                      draft since the last post
  node scripts/reddit_digest.mjs --open               also copy the body and open the form
  node scripts/reddit_digest.mjs --since YYYY-MM-DD   explicit start of the window
  node scripts/reddit_digest.mjs --min N              product changes needed to post (default 3)
  node scripts/reddit_digest.mjs --title "..."        override the proposed title
  node scripts/reddit_digest.mjs --mark-posted <url>  record a post in data/reddit_digest.json
  node scripts/reddit_digest.mjs --offline            git only, no GitHub API
  node scripts/reddit_digest.mjs --dry-run            print the draft instead of writing it`);
}
export function parseArgs(argv) {
  const flags = {
    open: false,
    offline: false,
    dryRun: false,
    min: 3,
    since: null,
    title: null,
    markPosted: null,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--open") flags.open = true;
    else if (arg === "--offline") flags.offline = true;
    else if (arg === "--dry-run") flags.dryRun = true;
    else if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    } else if (arg === "--min") {
      flags.min = Number(argv[++index]);
      if (!Number.isFinite(flags.min) || flags.min < 1) {
        throw new Error("--min needs a positive number");
      }
    } else if (arg === "--since") {
      flags.since = argv[++index];
      if (!flags.since || Number.isNaN(Date.parse(`${flags.since}T00:00:00Z`))) {
        throw new Error("--since needs a date, e.g. --since 2026-11-14");
      }
    } else if (arg === "--title") {
      flags.title = argv[++index];
      if (!flags.title) throw new Error("--title needs a value");
    } else if (arg === "--mark-posted") {
      flags.markPosted = argv[++index];
      if (!flags.markPosted) throw new Error("--mark-posted needs the post's URL");
    } else {
      throw new Error(`unknown option ${arg}`);
    }
  }
  return flags;
}
const EMPTY_STATE = { version: 1, lastPostedAt: null, lastSha: null, posts: [] };
export function readState() {
  if (!existsSync(STATE_FILE)) return { ...EMPTY_STATE, posts: [] };
  try {
    const parsed = JSON.parse(readFileSync(STATE_FILE, "utf8"));
    return {
      version: parsed.version ?? 1,
      lastPostedAt: parsed.lastPostedAt ?? null,
      lastSha: parsed.lastSha ?? null,
      posts: Array.isArray(parsed.posts) ? parsed.posts : [],
    };
  } catch (error) {
    console.warn(
      `digest: data/reddit_digest.json is unreadable (${error.message}); using an empty state`
    );
    return { ...EMPTY_STATE, posts: [] };
  }
}
export function writeState(state) {
  writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
}
export function sinceLastPost(entries, state, since) {
  if (since) {
    const cutoff = Date.parse(`${since}T00:00:00Z`);
    return entries.filter((entry) => Date.parse(entry.date) >= cutoff);
  }
  if (state.lastSha) {
    const index = entries.findIndex((entry) => entry.sha === state.lastSha);
    if (index > 0) return entries.slice(0, index);
    if (index === 0) return [];
  }
  const newest = Date.parse(entries[0]?.date ?? "");
  return entries.filter((entry) => Date.parse(entry.date) >= newest - 7 * DAY);
}
export function isPostable(entry) {
  return !entry.housekeeping && !NOT_A_POST.has(entry.type);
}
function rangeLabel(startIso, endIso) {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (start.getUTCFullYear() !== end.getUTCFullYear()) {
    return `${formatFullDay(startIso)} – ${formatFullDay(endIso)}`;
  }
  if (start.getUTCMonth() !== end.getUTCMonth()) {
    return `${formatDay(startIso)} – ${formatFullDay(endIso)}`;
  }
  return `${start.getUTCDate()}–${end.getUTCDate()} ${MONTHS[end.getUTCMonth()]} ${end.getUTCFullYear()}`;
}
export function composeDraft({ pool, ranked, flags, isFirstPost }) {
  const bullets = ranked.slice(0, MAX_BULLETS);
  const rest = ranked.slice(MAX_BULLETS);
  const grouped = new Map();
  for (const entry of bullets) {
    const label = scopeLabel(entry.scope);
    if (!grouped.has(label)) grouped.set(label, []);
    grouped.get(label).push(entry);
  }
  const singles = [];
  const sections = [];
  for (const [label, group] of grouped) {
    if (group.length === 1) singles.push(group[0]);
    else sections.push([label, group]);
  }
  const lines = [];
  const opening = isFirstPost ? "In the last seven days" : "Since the last update";
  const count =
    ranked.length === pool.length
      ? `${ranked.length} product change${ranked.length === 1 ? "" : "s"}`
      : `${pool.length} commits, ${ranked.length} of them product changes`;
  lines.push(`${opening} (${rangeLabel(pool[pool.length - 1].date, pool[0].date)}): ${count}.`);
  lines.push("");
  for (const entry of singles) lines.push(`- ${sentence(entry.subject)}`);
  if (singles.length > 0) lines.push("");
  for (const [label, group] of sections) {
    lines.push(`**${label}**`);
    for (const entry of group) lines.push(`- ${sentence(entry.subject)}`);
    lines.push("");
  }
  if (rest.length > 0) {
    const named = rest.slice(0, MAX_ALSO).map((entry) => sentence(entry.subject));
    const extra = rest.length - named.length;
    lines.push(`Also: ${named.join("; ")}${extra > 0 ? ` — and ${extra} more` : ""}.`);
    lines.push("");
  }
  lines.push(`Full history, commit by commit: ${SITE}/changelog#${monthKey(pool[0].date)}`);
  lines.push(`The roadmap, with statuses: ${SITE}/roadmap`);
  lines.push("");
  lines.push(QUESTIONS[isoWeek(pool[0].date) % QUESTIONS.length]);
  const lead = bullets[0];
  const proposed =
    flags.title?.trim() ||
    (lead && lead.type === "feat" && lead.subject.length <= 70
      ? sentence(lead.subject)
      : `What changed in TheoCompass — ${formatFullDay(pool[0].date)}`);
  const title = proposed.slice(0, 300);
  const frontMatter = [
    `<!-- draft for r/${SUBREDDIT}`,
    `     window: ${rangeLabel(pool[pool.length - 1].date, pool[0].date)}`,
    `     through: ${pool[0].sha} (${formatFullDay(pool[0].date)})`,
    `     edit the title and the closing question before posting -->`,
  ].join("\n");
  const body = lines.join("\n");
  const markdown = `${frontMatter}\n\n# ${title}\n\n${body}\n`;
  return { title, body, markdown, through: pool[0] };
}
