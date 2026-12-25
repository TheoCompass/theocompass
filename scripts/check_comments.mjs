#!/usr/bin/env node
/**
 * Reject high-confidence stale references in source comments: retired API
 * routes and literal paths to scripts that no longer exist. Comment quality is
 * reviewed by people; this guard intentionally does not flag TODO/FIXME/legacy
 * wording or impose a comment count.
 *
 * Run: node scripts/check_comments.mjs [--root PATH]
 * Tests: node --test scripts/test-comment-hygiene.test.mjs
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const SOURCE_SCOPES = [
  "theocompass-api/src",
  "frontend/app",
  "frontend/lib",
  "shared/rules",
  "scripts",
  "plugins",
];

const EXCLUDED_DIRECTORIES = new Set(["node_modules", ".git", ".next", ".venv"]);
const EXCLUDED_FILES = new Set([
  "seed.sql",
  "worker-configuration.d.ts",
  "changelog.generated.ts",
  "changelog-tasks.generated.ts",
]);

const LANGUAGES_BY_EXTENSION = new Map([
  [".ts", "js"],
  [".tsx", "js"],
  [".js", "js"],
  [".jsx", "js"],
  [".mjs", "js"],
  [".cjs", "js"],
  [".css", "css"],
  [".py", "hash"],
  [".sh", "hash"],
]);

export const RETIRED_ROUTES = Object.freeze([
  "/api/alignment",
  "/api/scoring",
  "/api/meta",
]);

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const RETIRED_ROUTE_RE = new RegExp(
  `${RETIRED_ROUTES.map(escapeRegExp).join("|")}(?![A-Za-z0-9_-])`,
  "g",
);
const SCRIPT_PATH_RE =
  /(^|[^A-Za-z0-9_./-])((?:\.\/)?scripts\/[A-Za-z0-9_./-]+\.(?:py|js|mjs|cjs|sh))\b/g;
const KEEP_RE = /comment-hygiene:\s*keep\s+[A-Za-z][A-Za-z0-9_-]*\b/;

function scanJavaScriptComments(source, { lineComments }) {
  const comments = [];
  let i = 0;
  let line = 1;
  const advance = (to) => {
    for (; i < to; i++) {
      if (source[i] === "\n") line++;
    }
  };

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (lineComments && ch === "/" && next === "/") {
      const start = line;
      const begin = i;
      let end = i + 2;
      while (end < source.length && source[end] !== "\n") end++;
      comments.push({ text: source.slice(begin, end), line: start });
      advance(end);
      continue;
    }

    if (ch === "/" && next === "*") {
      const start = line;
      const begin = i;
      const close = source.indexOf("*/", i + 2);
      const end = close === -1 ? source.length : close + 2;
      comments.push({ text: source.slice(begin, end), line: start });
      advance(end);
      continue;
    }

    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      let end = i + 1;
      while (end < source.length) {
        if (source[end] === "\\") {
          end += 2;
          continue;
        }
        if (source[end] === quote) {
          end++;
          break;
        }
        if (quote !== "`" && source[end] === "\n") break;
        end++;
      }
      advance(end);
      continue;
    }

    if (ch === "\n") line++;
    i++;
  }

  return comments;
}

function scanHashComments(source) {
  const comments = [];
  let i = 0;
  let line = 1;
  const advance = (to) => {
    for (; i < to; i++) {
      if (source[i] === "\n") line++;
    }
  };

  while (i < source.length) {
    const ch = source[i];

    if (ch === "#") {
      const start = line;
      const begin = i;
      let end = i + 1;
      while (end < source.length && source[end] !== "\n") end++;
      comments.push({ text: source.slice(begin, end), line: start });
      advance(end);
      continue;
    }

    if (ch === '"' || ch === "'") {
      const triple = source.startsWith(ch.repeat(3), i);
      const quote = triple ? ch.repeat(3) : ch;
      let end = i + quote.length;
      while (end < source.length) {
        if (source[end] === "\\") {
          end += 2;
          continue;
        }
        if (source.startsWith(quote, end)) {
          end += quote.length;
          break;
        }
        if (!triple && source[end] === "\n") break;
        end++;
      }
      advance(end);
      continue;
    }

    if (ch === "\n") line++;
    i++;
  }

  return comments;
}

function extractComments(source, language) {
  if (language === "hash") return scanHashComments(source);
  return scanJavaScriptComments(source, { lineComments: language === "js" });
}

function lineAt(comment, offset) {
  let line = comment.line;
  for (let i = 0; i < offset; i++) {
    if (comment.text[i] === "\n") line++;
  }
  return line;
}

function analyzeSource(source, filePath, root) {
  const language = LANGUAGES_BY_EXTENSION.get(extname(filePath).toLowerCase());
  if (!language) return { comments: 0, violations: [] };

  const comments = extractComments(source, language);
  const violations = [];

  for (const comment of comments) {
    if (KEEP_RE.test(comment.text)) continue;

    for (const match of comment.text.matchAll(RETIRED_ROUTE_RE)) {
      violations.push({
        file: filePath,
        line: lineAt(comment, match.index),
        kind: "retired-route",
        reference: match[0],
      });
    }

    for (const match of comment.text.matchAll(SCRIPT_PATH_RE)) {
      const scriptPath = match[2].replace(/^\.\//, "");
      if (!existsSync(join(root, scriptPath))) {
        violations.push({
          file: filePath,
          line: lineAt(comment, match.index),
          kind: "missing-script",
          reference: scriptPath,
        });
      }
    }
  }

  return { comments: comments.length, violations };
}

export function scanText(source, filePath, root = ROOT) {
  return analyzeSource(source, filePath, root).violations;
}

function walk(dir, files) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    if (entry.isDirectory()) {
      if (!EXCLUDED_DIRECTORIES.has(entry.name)) {
        walk(join(dir, entry.name), files);
      }
      continue;
    }
    if (!entry.isFile() || EXCLUDED_FILES.has(entry.name)) continue;
    if (LANGUAGES_BY_EXTENSION.has(extname(entry.name).toLowerCase())) {
      files.push(join(dir, entry.name));
    }
  }
}

export function scanRepository(root = ROOT) {
  const files = [];
  for (const scope of SOURCE_SCOPES) {
    const dir = join(root, scope);
    if (existsSync(dir)) walk(dir, files);
  }

  const violations = [];
  let comments = 0;
  for (const absolutePath of files.sort()) {
    const filePath = relative(root, absolutePath).replaceAll("\\", "/");
    const analysis = analyzeSource(
      readFileSync(absolutePath, "utf8"),
      filePath,
      root,
    );
    comments += analysis.comments;
    violations.push(...analysis.violations);
  }

  return { filesScanned: files.length, commentsScanned: comments, violations };
}

function describe(violation) {
  return violation.kind === "retired-route"
    ? `references retired API route ${violation.reference}`
    : `references missing script ${violation.reference}`;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const rootFlag = process.argv.indexOf("--root");
  const rootValue = rootFlag === -1 ? undefined : process.argv[rootFlag + 1];
  if (rootFlag !== -1 && !rootValue) {
    console.error("check:comments: --root requires a path");
    process.exit(2);
  }

  const result = scanRepository(rootValue ? resolve(rootValue) : ROOT);
  if (result.violations.length > 0) {
    for (const violation of result.violations) {
      console.error(
        `stale comment: ${violation.file}:${violation.line} ${describe(violation)} ` +
          `(remove it or mark the comment "comment-hygiene: keep <reason>")`,
      );
    }
    console.error(
      `comments: ${result.violations.length} stale references in ${result.filesScanned} files`,
    );
    process.exitCode = 1;
  } else {
    console.log(
      `comments: ${result.filesScanned} files, ${result.commentsScanned} comments checked, no stale references`,
    );
  }
}
