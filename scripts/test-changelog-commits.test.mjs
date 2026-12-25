import assert from "node:assert/strict";
import test from "node:test";

import { toEntry, HOUSEKEEPING_TYPES, isNoiseMergeCommit, selectWindow } from "./lib/changelog-commits.mjs";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const DATE = "2026-01-01T00:00:00.000Z";

function commit(overrides = {}) {
  return { sha: SHA, subject: "feat: a change", body: "", parents: [], date: DATE, ...overrides };
}

function emptyTasks() {
  return { byId: new Map(), bySheetId: new Map() };
}

function entry(overrides = {}) {
  return toEntry(commit(overrides), emptyTasks(), new Set());
}

test("chore, ci and build collapse into housekeeping; feat and fix do not", () => {
  assert.deepEqual([...HOUSEKEEPING_TYPES], ["chore", "ci", "build"]);
  for (const type of ["chore", "ci", "build"]) {
    assert.equal(entry({ subject: `${type}: tidy` }).housekeeping, true, type);
  }
  for (const type of ["feat", "fix", "refactor", "docs"]) {
    assert.equal(entry({ subject: `${type}: change` }).housekeeping, false, type);
  }
});

test("noise merges are housekeeping, a content merge is not", () => {
  const noise = [
    "Merge pull request #12 from owner/branch",
    "Merge branch 'feat/work'",
    "Merge remote-tracking branch 'origin/main'",
    "Merge chore/bump-deps",
  ];
  for (const subject of noise) {
    const entry = toEntry(commit({ subject, parents: ["a", "b"] }), emptyTasks(), new Set());
    assert.equal(entry.housekeeping, true, subject);
    assert.equal(entry.type, "merge", subject);
  }
  const real = toEntry(commit({ subject: "Merge main into feat/keep", parents: ["a", "b"] }), emptyTasks(), new Set());
  assert.equal(real.housekeeping, false);
});

test("the snapshot omits merge-only noise but keeps content merges and regular commits", () => {
  const noise = toEntry(
    commit({ subject: "Merge pull request #12 from owner/branch", parents: ["a", "b"] }),
    emptyTasks(),
    new Set(),
  );
  const contentMerge = toEntry(
    commit({ subject: "Merge main into feat/keep", parents: ["a", "b"] }),
    emptyTasks(),
    new Set(),
  );

  assert.equal(isNoiseMergeCommit(noise), true);
  assert.equal(isNoiseMergeCommit(contentMerge), false);
  assert.equal(isNoiseMergeCommit(entry({ subject: "chore: tidy" })), false);
  assert.equal(isNoiseMergeCommit(entry()), false);
});

test("Co-authored-by and Signed-off-by never reach the quote", () => {
  const entry = toEntry(
    commit({
      body: "Rewrites the sync path.\nCo-authored-by: Someone <someone@example.com>\nSigned-off-by: Another <another@example.com>\n",
    }),
    emptyTasks(),
    new Set(),
  );
  assert.equal(entry.lead, "Rewrites the sync path.");
  assert.ok(!JSON.stringify(entry).includes("Co-authored-by"));
  assert.ok(!JSON.stringify(entry).includes("Signed-off-by"));
});

test("an author object on the commit leaves no email on the entry", () => {
  const entry = toEntry(
    commit({ author: { name: "Someone", email: "someone@example.com" } }),
    emptyTasks(),
    new Set(),
  );
  assert.ok(!JSON.stringify(entry).includes("someone@example.com"));
  assert.ok(!JSON.stringify(entry).includes("author"));
});

test("Tasks: trailer resolves ids and reports the unresolved ones", () => {
  const tasks = { byId: new Map([["12", { id: "12" }]]), bySheetId: new Map() };
  const unresolved = new Set();
  const entry = toEntry(commit({ body: "Ties the row to the task.\n\nTasks: #12, #99" }), tasks, unresolved);
  assert.deepEqual(entry.tasks.map((task) => task.id), ["12"]);
  assert.deepEqual([...unresolved], ["#99"]);
  assert.equal(entry.lead, "Ties the row to the task.");
});

test("a commit without a parsable date falls back to the epoch", () => {
  assert.equal(entry({ date: "not a date" }).date, "1970-01-01T00:00:00.000Z");
});

test("the conventional prefix is split into type, scope and subject", () => {
  const entry = toEntry(commit({ subject: "fix(export): keep the sheet spelling" }), emptyTasks(), new Set());
  assert.equal(entry.type, "fix");
  assert.equal(entry.scope, "export");
  assert.equal(entry.subject, "keep the sheet spelling");
});

test("snapshot commits never consume the changelog window", () => {
  const day = (n) => new Date(Date.UTC(2026, 0, n)).toISOString();
  const real = (sha, date, subject = "feat: a change") => ({ sha, date, subject, body: "", parents: [] });
  const shas = (commits) => commits.map((c) => c.sha);
  const base = [real("a".repeat(40), day(1)), real("b".repeat(40), day(2))];
  const snapshot = real("c".repeat(40), day(3), "chore(changelog): refresh snapshot");

  assert.deepEqual(shas(selectWindow([...base, snapshot], 2)), shas(selectWindow(base, 2)));
  assert.deepEqual(
    shas(
      selectWindow(
        [real("d".repeat(40), "2026-01-03T00:30:00+01:00"), real("e".repeat(40), "2026-01-02T23:45:00Z")],
        2,
      ),
    ),
    ["e".repeat(40), "d".repeat(40)],
  );
});
