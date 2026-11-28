#!/usr/bin/env node
/**
 * The type ratchet.
 *
 * `docs/DESIGN_SYSTEM.md` says there are six type steps, one radius and one
 * serif. The tokens now back that up; this script backs up the tokens, because a
 * design system with no check is a convention, and conventions are what this
 * refactor was cleaning up after.
 *
 * It does not try to be clever. It counts class strings that cannot be part of
 * the system — a font size that is not one of the five, an arbitrary
 * `text-[0.9rem]`, a `rounded-lg`, a `font-serif`, an arbitrary `z-[60]` — and
 * compares the counts with `design-token-baseline.json`.
 *
 * The baseline exists because the quiz and the results surfaces still use the
 * pre-consolidation steps (`text-2xs`, `text-3xs`, `text-mini`). Those are pins,
 * not permissions: a count may fall and may never rise, so the migration can be
 * finished in its own pass without this refactor regressing behind it.
 *
 * Usage:
 *   node scripts/check_design_tokens.mjs           # compare with the baseline
 *   node scripts/check_design_tokens.mjs --update  # accept today's counts
 *
 * Wired up as `npm run check:tokens` in `frontend/`.
 */

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT } from "./lib/changelog-commits.mjs";

const APP = join(ROOT, "frontend", "app");
const BASELINE = join(ROOT, "scripts", "design-token-baseline.json");

const RULES = [
  {
    id: "legacy-type",
    re: /\btext-(?:4xs|3xs|2xs|mini)\b/g,
    hint: "the pre-consolidation names: use `meta` (11px) or `micro` (10px)",
  },
  {
    id: "off-step-type",
    re: /\btext-(?:xs|sm|base|lg|xl|2xl|3xl|4xl|5xl)\b/g,
    hint: "not a step in this system: use display, heading, body, control, meta or micro",
  },
  {
    id: "arbitrary-type",
    re: /\btext-\[[^\]]*(?:px|rem|em|vw)\]/g,
    hint: "an arbitrary font size; the five steps are the scale",
  },
  {
    id: "font-serif",
    re: /\bfont-serif\b/g,
    hint: "one serif: `font-display`",
  },
  {
    id: "stray-radius",
    // Strip the three legal spellings first, then any `rounded` left over is a
    // radius the system does not have: `rounded-lg`, `rounded-pill`,
    // `rounded-t-[1px]` and a bare `rounded` all fail here. `rounded-none` is
    // allowed, because zero is how a plate sits flush inside another, and
    // `rounded-full` is a circle, not a corner, so it is not counted at all.
    strip: /\brounded-(?:card|full|none)\b/g,
    re: /\brounded\b/g,
    hint: "one radius: `rounded-card` (6px). `rounded-full` is a circle, not a corner",
  },
  {
    id: "arbitrary-z",
    re: /\bz-\[/g,
    hint: "the ladder is 30 / 40 / 50; see docs/DESIGN_SYSTEM.md",
  },
];

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

function count() {
  const counts = {};
  for (const path of walk(APP)) {
    if (!/\.tsx?$/.test(path)) continue;
    // Comments are prose about the old system, not uses of it: `_Heading`'s
    // docstring names `text-2xl md:text-3xl` to explain what it replaced.
    const text = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const rule of RULES) {
      const scanned = rule.strip ? text.replace(rule.strip, " ") : text;
      const hits = scanned.match(rule.re)?.length ?? 0;
      if (hits === 0) continue;
      const file = relative(ROOT, path).replaceAll("\\", "/");
      counts[`${file} ${rule.id}`] = hits;
    }
  }
  return counts;
}

const current = count();
const total = Object.values(current).reduce((sum, n) => sum + n, 0);
const args = new Set(process.argv.slice(2));

if (args.has("--update")) {
  const ordered = Object.fromEntries(Object.entries(current).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(BASELINE, `${JSON.stringify(ordered, null, 2)}\n`);
  console.log(`design tokens: baseline written, ${total} pinned occurrences`);
  process.exit(0);
}

let baseline;
try {
  baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
} catch {
  console.error("design tokens: no baseline; run with --update to accept today's counts");
  process.exit(1);
}

const regressions = [];
const improvements = [];
for (const [key, n] of Object.entries(current)) {
  const pinned = baseline[key] ?? 0;
  if (n > pinned) regressions.push({ key, pinned, n });
  if (n < pinned) improvements.push({ key, pinned, n });
}
for (const [key, pinned] of Object.entries(baseline)) {
  if (!(key in current)) improvements.push({ key, pinned, n: 0 });
}

for (const { key, pinned, n } of improvements) {
  const [file, ruleId] = key.split(" ");
  const hint = RULES.find((rule) => rule.id === ruleId)?.hint ?? "";
  console.log(`  lower the baseline: ${file} ${ruleId} ${pinned} -> ${n} (${hint})`);
}

if (regressions.length > 0) {
  console.error("design tokens: new off-system classes");
  for (const { key, pinned, n } of regressions) {
    const [file, ruleId] = key.split(" ");
    const hint = RULES.find((rule) => rule.id === ruleId)?.hint ?? "";
    console.error(`  ${file}: ${ruleId} ${pinned} -> ${n} - ${hint}`);
  }
  console.error(
    "\nUse the recipe instead (Heading, SectionIntro, Section, Container, Button, .meta),\n" +
      "or lower the pin deliberately with `node scripts/check_design_tokens.mjs --update`."
  );
  process.exit(1);
}

console.log(`design tokens: ${total} pinned occurrences, no regressions`);
