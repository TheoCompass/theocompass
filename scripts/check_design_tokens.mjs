#!/usr/bin/env node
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
    re: /(?<![-\w])font-serif(?![\w-])/g,
    hint: "one serif: `font-display`",
  },
  {
    id: "font-mono",
    re: /(?<![-\w])font-mono(?![\w-])/g,
    hint: "no third family: `.num` gives tabular figures in `font-sans`",
  },
  {
    id: "font-bold",
    re: /\bfont-bold\b/g,
    hint: "one bold per surface: 600 (`font-semibold`). 700 is for nothing",
  },
  {
    id: "italic",
    re: /(?<![-\w])italic\b/g,
    hint: "no italics: emphasis is weight and ink, not a slant",
  },
  {
    id: "stray-caps",
    re: /(?<![-\w])uppercase\b/g,
    hint: "caps belong to `.meta` (11px label) or `.caps` (10px marking), never to a caller",
  },
  {
    id: "stray-tracking",
    re: /\btracking-(?!tight\b|normal\b)[\w[]/g,
    hint: "letterspacing is part of a recipe (`0.09em` in `.meta`/`.caps`); `tracking-tight` and `tracking-normal` are the only exceptions",
  },
  {
    id: "stray-radius",
    strip: /\brounded-(?:[tblr]-)?(?:card|full|none)\b/g,
    re: /\brounded\b/g,
    hint: "one radius: `rounded-card` (6px). `rounded-full` is a circle, not a corner",
  },
  {
    id: "inline-radius",
    re: /\bborderRadius\b/g,
    hint: "a radius in an inline style is a second radius the class check cannot see",
  },
  {
    id: "arbitrary-z",
    re: /\bz-\[/g,
    hint: "the ladder is 0 / 10 / 20 / 30 / 40 / 50 / 60; see docs/DESIGN_SYSTEM.md",
  },
  {
    id: "shadow",
    strip: /\S*(?:shadow-none|shadow-plate|shadow-lift|shadow-float)\b/g,
    re: /\bshadow(?:-|\b)|drop-shadow/g,
    hint: "elevation is shadow-plate, shadow-lift or shadow-float; see docs/DESIGN_SYSTEM.md",
  },
];
const CLASS_ATTR = /className\s*=\s*(?:\{`|\{cx\(|["'])([\s\S]*?)(?:`\}|["'])/g;
const CLASS_RULES = [
  {
    id: "box-without-corner",
    test(cls) {
      if (/\brounded/.test(cls)) return false;
      if (/\b(?:sr-only|absolute inset-0|h-px|w-px|-mx-|chrome-band|divide-)\b/.test(cls)) return false;
      if (/\bh-(?:1\.5|2|2\.5|3|3\.5|4)\b/.test(cls)) return false;
      if (!/(?:^|\s)border(?:-[0-9])?(?:\s|$)/.test(cls)) return false;
      const padded = /(?:^|\s)p[xytblr]?-/.test(cls);
      const filled = /(?:^|\s)bg-(?:[a-z]|\[)/.test(cls);
      return padded || filled;
    },
    hint: "a four-sided box with no corner: add `rounded-card` (and `overflow-hidden` when its children reach the edge)",
  },
  {
    id: "display-off-step",
    test(cls) {
      if (!/\bfont-display\b/.test(cls)) return false;
      return !/\btext-(?:display|heading)\b/.test(cls);
    },
    hint: "the display serif at heading size only: pair `font-display` with `text-heading` or `text-display`",
  },
  {
    id: "display-weight",
    test(cls) {
      if (!/\bfont-display\b/.test(cls)) return false;
      return !/\bfont-semibold\b/.test(cls);
    },
    hint: "the display serif is 600 everywhere: pair `font-display` with `font-semibold`",
  },
];
function jsxTags(text) {
  const tags = [];
  for (let i = text.indexOf("<"); i !== -1; i = text.indexOf("<", i + 1)) {
    const opening = /^<([a-z][\w.-]*)/.exec(text.slice(i));
    if (!opening) continue;
    let depth = 0;
    let quote = null;
    let end = i + opening[0].length;
    for (; end < text.length; end++) {
      const ch = text[end];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'" || ch === "`") {
        quote = ch;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
      } else if (ch === ">" && depth === 0) {
        break;
      }
    }
    tags.push(text.slice(i, end + 1));
  }
  return tags;
}
const ELEMENT_RULES = [
  {
    id: "unweighted-strong",
    find(text) {
      return [...text.matchAll(/<strong\b[^>]*>/g)]
        .map((match) => match[0])
        .filter((tag) => !/\bfont-(?:medium|semibold|normal)\b/.test(tag));
    },
    hint: "`<strong>` renders at 700: add `font-semibold` (the ladder's 600) or use a `span`",
  },
  {
    id: "second-h1",
    find(text) {
      return [...text.matchAll(/<h1\b[^>]*>/g)]
        .map((match) => match[0])
        .filter((tag) => !/\bsr-only\b/.test(tag))
        .slice(1);
    },
    hint: "one `h1` per page: a second visible one splits the outline (`sr-only` is exempt)",
  },
  {
    id: "clickable-without-cursor",
    find(text) {
      return jsxTags(text).filter((tag) => {
        const name = /^<([a-z][\w.-]*)/.exec(tag)[1];
        if (/^(?:button|a|summary|select|input|textarea)$/.test(name)) return false;
        return /\bonClick=/.test(tag) && !/cursor-|cursor:/.test(tag);
      });
    },
    hint: "an `onClick` on an element with no native affordance: add `cursor-pointer`, or `cursor-default` when it is a dismiss scrim",
  },
];
const hintFor = (ruleId) =>
  [...RULES, ...ELEMENT_RULES].find((rule) => rule.id === ruleId)?.hint ?? "";
function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}
function classStrings(text) {
  const out = [];
  for (const match of text.matchAll(CLASS_ATTR)) {
    out.push(match[1].replace(/\$\{[\s\S]*?\}/g, " DYN "));
  }
  return out;
}
function count() {
  const counts = {};
  const bump = (file, ruleId) => {
    const key = `${file} ${ruleId}`;
    counts[key] = (counts[key] ?? 0) + 1;
  };
  for (const path of walk(APP)) {
    if (!/\.tsx?$/.test(path)) continue;
    const text = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const file = relative(ROOT, path).replaceAll("\\", "/");
    for (const rule of RULES) {
      const scanned = rule.strip ? text.replace(rule.strip, " ") : text;
      const hits = scanned.match(rule.re)?.length ?? 0;
      if (hits === 0) continue;
      counts[`${file} ${rule.id}`] = hits;
    }
    for (const cls of classStrings(text)) {
      for (const rule of CLASS_RULES) {
        if (rule.test(cls)) bump(file, rule.id);
      }
    }
    for (const rule of ELEMENT_RULES) {
      const hits = rule.find(text).length;
      if (hits === 0) continue;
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
  console.log(`  lower the baseline: ${file} ${ruleId} ${pinned} -> ${n} (${hintFor(ruleId)})`);
}
if (regressions.length > 0) {
  console.error("design tokens: new off-system classes");
  for (const { key, pinned, n } of regressions) {
    const [file, ruleId] = key.split(" ");
    console.error(`  ${file}: ${ruleId} ${pinned} -> ${n} - ${hintFor(ruleId)}`);
  }
  console.error(
    "\nUse the recipe instead (Heading, SectionIntro, Section, Container, Button, .meta, .caps),\n" +
      "or lower the pin deliberately with `node scripts/check_design_tokens.mjs --update`."
  );
  process.exit(1);
}
console.log(`design tokens: ${total} pinned occurrences, no regressions`);
