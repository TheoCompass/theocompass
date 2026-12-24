#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, collectEntries } from "./lib/changelog-commits.mjs";
import {
  DAY,
  OUT_DIR,
  SUBREDDIT,
  composeDraft,
  formatFullDay,
  isPostable,
  log,
  parseArgs,
  readState,
  sentence,
  sinceLastPost,
  writeState,
} from "./lib/reddit-digest-core.mjs";
function copyToClipboard(text) {
  if (process.platform !== "darwin") return false;
  try {
    execFileSync("pbcopy", [], { input: text });
    return true;
  } catch {
    return false;
  }
}
function openSubmitForm(title) {
  if (process.platform !== "darwin") return false;
  const url =
    `https://www.reddit.com/r/${SUBREDDIT}/submit` +
    `?type=self&title=${encodeURIComponent(title)}`;
  try {
    execFileSync("open", [url]);
    return true;
  } catch {
    return false;
  }
}
function readDraft(path) {
  if (!existsSync(path)) return null;
  const text = readFileSync(path, "utf8");
  const heading = text.split("\n").find((line) => line.startsWith("# "));
  const through = /through:\s*([0-9a-f]{40})/i.exec(text);
  const bodyStart = text.indexOf("\n# ");
  return {
    path,
    title: heading ? heading.slice(2).trim() : null,
    body: bodyStart === -1 ? text.trim() : text.slice(bodyStart + 1).replace(/^# .*\n+/, "").trim(),
    sha: through ? through[1] : null,
  };
}
function latestDraft() {
  if (!existsSync(OUT_DIR)) return null;
  const names = readdirSync(OUT_DIR)
    .filter((name) => /^reddit-\d{4}-\d{2}-\d{2}\.md$/.test(name))
    .sort();
  if (names.length === 0) return null;
  return readDraft(join(OUT_DIR, names[names.length - 1]));
}
function recordPost(state, { url, title, sha, date }) {
  const post = {
    sha,
    date,
    recordedAt: new Date().toISOString(),
    title: title ?? "(untitled)",
    url,
  };
  const next = {
    version: 1,
    lastPostedAt: post.recordedAt,
    lastSha: post.sha,
    posts: [...state.posts, post],
  };
  writeState(next);
  log(`digest: recorded ${url}`);
  log(`digest: the next window opens after ${sha.slice(0, 7)} (${formatFullDay(date)})`);
  return 0;
}
async function main() {
  const flags = parseArgs(process.argv.slice(2));
  const state = readState();
  const { entries } = await collectEntries({
    offline: flags.offline,
    label: "digest",
    log,
    warn: (message) => console.warn(`digest: ${message}`),
  });
  if (entries.length === 0) {
    console.warn("digest: no commits found — run this from a checkout of the repository");
    return 1;
  }
  if (flags.markPosted) {
    if (!/^https?:\/\/(www\.)?reddit\.com\/r\/[^/]+\/comments\//i.test(flags.markPosted)) {
      console.warn(`digest: ${flags.markPosted} does not look like a Reddit post permalink`);
      return 1;
    }
    const draft = latestDraft();
    const through = draft?.sha
      ? entries.find((entry) => entry.sha === draft.sha) ?? entries[0]
      : entries[0];
    return recordPost(state, {
      url: flags.markPosted,
      title: flags.title ?? draft?.title ?? null,
      sha: through.sha,
      date: through.date,
    });
  }
  const pool = sinceLastPost(entries, state, flags.since);
  const ranked = pool.filter(isPostable);
  log(
    `digest: ${entries.length} commits in history, ${pool.length} in the window, ${ranked.length} postable`
  );
  if (ranked.length < flags.min) {
    log(
      `digest: ${ranked.length} product change${ranked.length === 1 ? "" : "s"} in the window ` +
        `(threshold ${flags.min}) — nothing worth announcing this week`
    );
    if (ranked.length > 0) {
      log(`digest: what there is — ${ranked.map((entry) => sentence(entry.subject)).join("; ")}`);
    }
    return 0;
  }
  if (state.lastPostedAt && !flags.since) {
    const elapsed = Date.now() - Date.parse(state.lastPostedAt);
    if (elapsed < 5 * DAY) {
      const hours = Math.max(1, Math.round(elapsed / 3_600_000));
      const ago = hours < 24 ? `${hours} hour${hours === 1 ? "" : "s"}` : `${Math.round(hours / 24)} days`;
      log(
        `digest: the last post was ${ago} ago — wait until ` +
          `${formatFullDay(new Date(Date.parse(state.lastPostedAt) + 5 * DAY).toISOString())}, ` +
          `or pass --since to choose the window yourself`
      );
      return 0;
    }
  }
  const draft = composeDraft({
    pool,
    ranked,
    flags,
    isFirstPost: !state.lastSha && !flags.since,
  });
  if (flags.dryRun) {
    console.log(draft.markdown);
    return 0;
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const path = join(OUT_DIR, `reddit-${draft.through.date.slice(0, 10)}.md`);
  const existing = readDraft(path);
  if (existing) {
    log(`digest: keeping the draft at ${path} — delete it to regenerate`);
  } else {
    writeFileSync(path, draft.markdown);
    log(`digest: title — ${draft.title}`);
    log(`digest: wrote ${path}`);
    log("digest: the title and the closing question are proposals; edit them before posting");
  }
  if (flags.open) {
    const final = existing ?? draft;
    const title = final.title ?? draft.title;
    const body = final.body ?? draft.body;
    const copied = copyToClipboard(body);
    const opened = openSubmitForm(title);
    if (copied) log("digest: body copied to the clipboard — paste it into the form");
    if (opened) log(`digest: opened r/${SUBREDDIT}'s submit form`);
    if (!copied || !opened) {
      log(`digest: could not open the form automatically; the draft is at ${path}`);
    }
  }
  log(`digest: after posting, record it — node scripts/reddit_digest.mjs --mark-posted <url>`);
  return 0;
}
main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`digest: ${error.stack ?? error.message}`);
    process.exit(1);
  }
);
