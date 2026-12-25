/**
 * Tests for the source-comment stale-reference guard.
 *
 * Run: node --test scripts/test-comment-hygiene.test.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { scanRepository, scanText } from "./check_comments.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function fixture(t, files) {
  const root = mkdtempSync(join(tmpdir(), "theocompass-comments-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    const absolute = join(root, path);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
  return root;
}

describe("comment hygiene scanner", () => {
  it("flags retired routes only inside comments", (t) => {
    const root = fixture(t, {});
    const source = [
      'const route = "/api/meta"; // old /api/meta endpoint',
      "/* legacy /api/scoring route */",
      "const note = `literal // /api/alignment`;",
      'const label = "scripts/missing.py";',
    ].join("\n");
    const violations = scanText(source, "frontend/lib/sample.ts", root);
    assert.deepEqual(
      violations.map((v) => [v.line, v.kind, v.reference]),
      [
        [1, "retired-route", "/api/meta"],
        [2, "retired-route", "/api/scoring"],
      ],
    );
  });

  it("checks Python hash comments and ignores quoted hashes", (t) => {
    const root = fixture(t, {});
    const source = [
      'query = "# not a comment /api/meta"',
      "import os  # see scripts/old_tool.py",
      '"""',
      "not a comment: /api/alignment",
      '"""',
    ].join("\n");
    const violations = scanText(source, "scripts/sample.py", root);
    assert.deepEqual(
      violations.map((v) => [v.line, v.kind, v.reference]),
      [[2, "missing-script", "scripts/old_tool.py"]],
    );
  });

  it("flags missing literal script paths but accepts existing ones", (t) => {
    const root = fixture(t, {
      "scripts/present.mjs": "export {};\n",
    });
    const source = [
      "// Run scripts/present.mjs",
      "// Run ./scripts/missing.py",
      "// A glob scripts/*.mjs is not a literal path",
    ].join("\n");
    const violations = scanText(source, "shared/rules/sample.js", root);
    assert.deepEqual(
      violations.map((v) => [v.line, v.kind, v.reference]),
      [[2, "missing-script", "scripts/missing.py"]],
    );
  });

  it("allows an explicit keep marker with a reason", (t) => {
    const root = fixture(t, {});
    const source = [
      "// comment-hygiene: keep documents retired /api/meta",
      "// comment-hygiene: keep /api/meta",
      "/* comment-hygiene: keep migration history for /api/scoring */",
    ].join("\n");
    const violations = scanText(source, "frontend/lib/sample.ts", root);
    assert.deepEqual(
      violations.map((v) => [v.line, v.reference]),
      [[2, "/api/meta"]],
    );
  });

  it("ignores generated files, excluded directories, and unrelated scopes", (t) => {
    const stale = "// removed /api/meta route\n";
    const root = fixture(t, {
      "frontend/lib/clean.ts": "export const value = 1;\n",
      "frontend/lib/changelog.generated.ts": stale,
      "frontend/lib/changelog-tasks.generated.ts": stale,
      "frontend/.next/out.js": stale,
      "frontend/node_modules/pkg/index.js": stale,
      "docs/notes.md": stale,
      "scripts/present.mjs": "export {};\n",
    });
    const result = scanRepository(root);
    assert.deepEqual(result.violations, []);
    assert.equal(result.filesScanned, 2);
  });

  it("passes on the current repository", () => {
    const result = scanRepository(ROOT);
    assert.deepEqual(result.violations, []);
    assert.ok(result.filesScanned > 0);
  });
});
