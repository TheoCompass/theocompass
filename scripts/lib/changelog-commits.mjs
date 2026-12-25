import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import https from "node:https";
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const REPO = "TheoCompass/theocompass";
export const BRANCH = "main";
const GIT_DEPTH = 300;
const FETCH_DEPTH = GIT_DEPTH + 100;
const MAX_API_PAGES = Math.ceil(FETCH_DEPTH / 100);
const API_PAGE_SIZE = 100;
export const HOUSEKEEPING_TYPES = new Set(["chore", "ci", "build"]);
const NOISE_MERGE = /^Merge (pull request|branch|remote-tracking|chore)/i;
const isSnapshotCommit = (entry) =>
  entry.type === "chore" && (entry.scope ?? "").toLowerCase() === "changelog";
const isSnapshotSubject = (subject) => {
  const parsed = CONVENTIONAL.exec(String(subject ?? "").trim());
  return !!parsed && parsed[1].toLowerCase() === "chore" && (parsed[2] ?? "").trim().toLowerCase() === "changelog";
};
export const isNoiseMergeCommit = (entry) =>
  entry.type === "merge" && entry.housekeeping;
export const CONVENTIONAL = /^([A-Za-z]+)(?:\(([^)]+)\))?!?:\s+(.+)$/;
const TASK_TRAILER = /^Tasks?:\s*(.+)$/i;
const DROPPED_TRAILER = /^(Co-authored-by|Signed-off-by):/i;
function ensureFullHistory({ root = ROOT, warn = () => {} } = {}) {
  try {
    const shallow = execFileSync("git", ["rev-parse", "--is-shallow-repository"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (shallow !== "true") return;
    warn("shallow clone detected; fetching history for changelog verification");
    execFileSync("git", ["fetch", "--unshallow", "--quiet"], {
      cwd: root,
      stdio: ["ignore", "ignore", "ignore"],
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      timeout: 60_000,
    });
  } catch (error) {
    warn(`could not complete shallow git history (${error.code ?? error.message}); using available history`);
  }
}
export function loadTasks(root = ROOT, warn = () => {}) {
  const byId = new Map();
  const bySheetId = new Map();
  const roadmapJson = join(root, "data", "roadmap.json");
  if (!existsSync(roadmapJson)) {
    warn("data/roadmap.json is missing; Task: trailers cannot resolve");
    return { byId, bySheetId };
  }
  let data;
  try {
    data = JSON.parse(readFileSync(roadmapJson, "utf8"));
  } catch (error) {
    warn(`data/roadmap.json is unreadable (${error.message})`);
    return { byId, bySheetId };
  }
  for (const phase of data.phases ?? []) {
    for (const task of phase.tasks ?? []) {
      if (!task?.id) continue;
      const ref = {
        id: String(task.id),
        label: String(task.sheetId ?? task.id),
        name: String(task.name ?? ""),
      };
      byId.set(ref.id.toLowerCase(), ref);
      bySheetId.set(ref.label.toLowerCase(), ref);
    }
  }
  return { byId, bySheetId };
}
export function readGitLog({ root = ROOT, depth = GIT_DEPTH, warn = () => {} } = {}) {
  ensureFullHistory({ root, warn });
  const format = "%H%x1f%cI%x1f%P%x1f%s%x1f%b%x1e";
  let raw;
  try {
    raw = execFileSync("git", ["log", "-n", String(depth), `--format=${format}`], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 32 * 1024 * 1024,
    });
  } catch (error) {
    warn(`git log unavailable (${error.code ?? error.message}); using the API alone`);
    return [];
  }
  return raw
    .split("\x1e")
    .map((record) => record.trim())
    .filter(Boolean)
    .map((record) => {
      const [sha, date, parents, subject, body] = record.split("\x1f");
      return {
        sha,
        date,
        parents: parents ? parents.split(" ").filter(Boolean) : [],
        subject,
        body: body ?? "",
      };
    })
    .filter((commit) => /^[0-9a-f]{40}$/i.test(commit.sha ?? ""));
}
function httpsJson(url, headers) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        if (response.statusCode !== 200) {
          reject(new Error(`HTTP ${response.statusCode} — ${text.slice(0, 180)}`));
          return;
        }
        try {
          resolve(JSON.parse(text));
        } catch (error) {
          reject(new Error(`unparseable JSON — ${error.message}`));
        }
      });
    });
    request.on("error", reject);
    request.setTimeout(15_000, () => request.destroy(new Error("timed out")));
  });
}
export async function readGitHub() {
  const commits = [];
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "theocompass-changelog-build",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  for (let page = 1; page <= MAX_API_PAGES; page += 1) {
    const url =
      `https://api.github.com/repos/${REPO}/commits` +
      `?sha=${encodeURIComponent(BRANCH)}&per_page=${API_PAGE_SIZE}&page=${page}`;
    const payload = await httpsJson(url, headers);
    if (!Array.isArray(payload)) throw new Error("unexpected payload: not a list of commits");
    for (const item of payload) {
      const message = String(item?.commit?.message ?? "");
      const newline = message.indexOf("\n");
      commits.push({
        sha: String(item?.sha ?? ""),
        date: String(item?.commit?.committer?.date ?? item?.commit?.author?.date ?? ""),
        parents: (item?.parents ?? []).map((parent) => String(parent?.sha ?? "")),
        subject: newline === -1 ? message : message.slice(0, newline),
        body: newline === -1 ? "" : message.slice(newline + 1),
      });
    }
    if (payload.length < API_PAGE_SIZE) break;
  }
  return commits;
}
export function toEntry(commit, tasks, unresolved) {
  const rawSubject = String(commit.subject ?? "").trim();
  const parents = commit.parents ?? [];
  let type = "change";
  let scope = null;
  let subject = rawSubject;
  const conventional = CONVENTIONAL.exec(rawSubject);
  if (conventional) {
    type = conventional[1].toLowerCase();
    scope = conventional[2] ? conventional[2].trim() : null;
    subject = conventional[3].trim();
  } else if (/^Merge\b/.test(rawSubject)) {
    type = "merge";
  }
  const refs = [];
  const kept = [];
  for (const line of String(commit.body ?? "").split("\n")) {
    const trailer = TASK_TRAILER.exec(line.trim());
    if (trailer) {
      for (const token of trailer[1].split(/[,\s]+/).filter(Boolean)) {
        const key = token.replace(/^#/, "").toLowerCase();
        const ref = tasks.byId.get(key) ?? tasks.bySheetId.get(key);
        if (ref) {
          if (!refs.some((known) => known.id === ref.id)) refs.push(ref);
        } else {
          unresolved.add(token);
        }
      }
      continue;
    }
    if (DROPPED_TRAILER.test(line.trim())) continue;
    kept.push(line);
  }
  const opening = kept.join("\n").trim().split(/\n\s*\n/)[0] ?? "";
  const quoted = /^\s*[-*]\s+/.test(opening) ? opening.split(/\n(?=[-*]\s)/)[0] : opening;
  const lead = quoted
    .replace(/^\s*[-*]\s+/, "")
    .replace(/\s*\n\s*/g, " ")
    .trim();
  const parsed = new Date(commit.date);
  const date = Number.isNaN(parsed.getTime()) ? "1970-01-01T00:00:00.000Z" : parsed.toISOString();
  const sha = String(commit.sha);
  return {
    sha,
    short: sha.slice(0, 7),
    date,
    type,
    scope,
    subject,
    lead,
    tasks: refs,
    merge: parents.length > 1,
    housekeeping:
      HOUSEKEEPING_TYPES.has(type) || (type === "merge" && NOISE_MERGE.test(rawSubject)),
    url: `https://github.com/${REPO}/commit/${sha}`,
  };
}
export function compare(left, right) {
  if (left.date !== right.date) return left.date < right.date ? 1 : -1;
  return left.sha < right.sha ? 1 : -1;
}
const instant = (commit) => {
  const parsed = Date.parse(commit.date);
  return Number.isNaN(parsed) ? 0 : parsed;
};
// Snapshot commits must not consume window slots: otherwise every refresh
// pushes the oldest entry out and the fresh snapshot is stale on the next run.
export function selectWindow(commits, size = GIT_DEPTH) {
  return [...commits]
    .filter((commit) => !isSnapshotSubject(commit.subject))
    .sort((left, right) => instant(right) - instant(left) || (left.sha < right.sha ? 1 : -1))
    .slice(0, size);
}
export async function collectEntries({
  offline = false,
  label = "changelog",
  root = ROOT,
  log = () => {},
  warn = () => {},
} = {}) {
  const tasks = loadTasks(root, warn);
  const bySha = new Map();
  if (!offline) {
    try {
      const remote = await readGitHub();
      for (const commit of remote) {
        if (/^[0-9a-f]{40}$/i.test(commit.sha)) bySha.set(commit.sha, commit);
      }
      log(`${label}: ${bySha.size} commits from the GitHub API`);
    } catch (error) {
      warn(`${error.message} — keeping the API side empty`);
    }
  }
  const local = readGitLog({ root, depth: FETCH_DEPTH, warn });
  for (const commit of local) bySha.set(commit.sha, commit);
  log(`${label}: ${local.length} commits from git log`);
  const unresolved = new Set();
  const entries = selectWindow([...bySha.values()])
    .map((commit) => toEntry(commit, tasks, unresolved))
    .filter((entry) => !isSnapshotCommit(entry) && !isNoiseMergeCommit(entry));
  entries.sort(compare);
  return { entries, unresolved, apiCount: bySha.size - local.length, gitCount: local.length };
}
