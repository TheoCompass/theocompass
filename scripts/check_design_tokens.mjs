#!/usr/bin/env node
/**
 * The design ratchet.
 *
 * `docs/DESIGN_SYSTEM.md` says there are six type steps, one radius, one serif
 * and one sans. The tokens now back that up; this script backs up the tokens,
 * because a design system with no check is a convention, and conventions are
 * what this refactor was cleaning up after.
 *
 * It does not try to be clever. It counts class strings that cannot be part of
 * the system — a font size that is not one of the six, an arbitrary
 * `text-[0.9rem]`, a `rounded-lg`, a `font-serif`, a `font-mono`, an `italic`, a
 * `font-bold`, an `uppercase` or a `tracking-wide` outside `.meta`/`.caps`, a
 * `<strong>` with no weight on it, a second visible `<h1>`, an `onClick` on a
 * non-control with no cursor — and compares the counts with
 * `design-token-baseline.json`.
 *
 * The baseline is empty. It held `/mod/feedback`'s two pre-consolidation steps
 * (`text-2xs`, `text-3xs`) and the `text-sm`/`text-lg` names beside them while
 * that surface was migrated; that pass is done, so the pins are at zero. A pin
 * may fall and may never rise, and zero is the floor: every class string in
 * `frontend/app` is now on the system, and the next off-system class fails here.
 * `--update` still exists to accept a deliberate new exception, which is the one
 * way the JSON should ever change again.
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
    // The ban is on the *class*. A custom property may be called anything:
    // `--font-serif-display` in `layout.tsx` names the display face, and a
    // trailing `\b` alone counts its hyphen as the end of a word.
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
    // Not `not-italic`, which is the reset, nor a class that merely ends in the
    // word: a synthesised oblique is the bug.
    re: /(?<![-\w])italic\b/g,
    hint: "no italics: emphasis is weight and ink, not a slant",
  },
  {
    id: "stray-caps",
    // `normal-case` is the reset: it does not contain the word, so this fires on
    // the *applied* transform only. Two recipes own it — `.meta` at 11px for the
    // label line, `.caps` at whatever `text-micro` sets for instrument markings.
    // Ten markings spelled it themselves, with three different trackings, which
    // is why both caps rules exist.
    re: /(?<![-\w])uppercase\b/g,
    hint: "caps belong to `.meta` (11px label) or `.caps` (10px marking), never to a caller",
  },
  {
    id: "stray-tracking",
    // Two spellings are legal and neither adds the caps tracking: `tracking-tight`
    // is the wordmark lockup, which is set tighter on purpose, and
    // `tracking-normal` is the reset that takes the letterspacing back off an
    // aside inside a `.meta` line.
    re: /\btracking-(?!tight\b|normal\b)[\w[]/g,
    hint: "letterspacing is part of a recipe (`0.09em` in `.meta`/`.caps`); `tracking-tight` and `tracking-normal` are the only exceptions",
  },
  {
    id: "stray-radius",
    // Strip the legal spellings first, then any `rounded` left over is a radius
    // the system does not have: `rounded-lg`, `rounded-pill`, `rounded-t-[1px]`
    // and a bare `rounded` all fail here. `rounded-none` is allowed, because zero
    // is how a plate sits flush inside another, `rounded-full` is a circle, not a
    // corner, and `rounded-t-card` is a genuinely flush panel's half — the corner
    // its `rounded-card` neighbour would otherwise square off.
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
    // `shadow-none` is a reset, not a shadow — a UA control ships with its own
    // drop shadow and this removes it. Stripping it first keeps the rule about
    // *added* depth, the way `not-italic` is exempt from `italic`. The three
    // elevation names are the system's own scale, in globals.css. A shadow
    // inside a pseudo-element (`::-webkit-slider-thumb`) cannot be written as a
    // utility at all, so it lives on `.range-thumb` in globals.css instead.
    strip: /\S*(?:shadow-none|shadow-plate|shadow-lift|shadow-float)\b/g,
    re: /\bshadow(?:-|\b)|drop-shadow/g,
    hint: "elevation is shadow-plate, shadow-lift or shadow-float; see docs/DESIGN_SYSTEM.md",
  },
];

/** A class list, however it was written: `"…"`, `` `…` `` or `{cx("…")}`. */
const CLASS_ATTR = /className\s*=\s*(?:\{`|\{cx\(|["'])([\s\S]*?)(?:`\}|["'])/g;

/**
 * The two rules that need the class list, not one line of it.
 *
 * Both are about a *combination* of classes, which a flat regex cannot see: a
 * four-sided box needs a corner, and the display serif needs its weight. They
 * run over every `className` attribute in the file.
 */
const CLASS_RULES = [
  {
    id: "box-without-corner",
    test(cls) {
      if (/\brounded/.test(cls)) return false;
      // Not a box: invisible, a full-bleed band, a divider, or a marker/dot.
      if (/\b(?:sr-only|absolute inset-0|h-px|w-px|-mx-|chrome-band|divide-)\b/.test(cls)) return false;
      if (/\bh-(?:1\.5|2|2\.5|3|3\.5|4)\b/.test(cls)) return false;
      // Four sides. `border-l-2` is a stripe on a panel, not a box; `border` and
      // `border-2` are the outline this rule is about.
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
      // `sm:text-heading` counts: the wordmark is `body` on a phone and `heading`
      // from `sm`, and that is one pairing, not a violation.
      return !/\btext-(?:display|heading)\b/.test(cls);
    },
    hint: "the display serif at heading size only: pair `font-display` with `text-heading` or `text-display`",
  },
  {
    id: "display-weight",
    test(cls) {
      if (!/\bfont-display\b/.test(cls)) return false;
      // Sixteen headings spelled out `font-display text-heading` and rendered at
      // 400, because the size was right and the weight was simply forgotten. The
      // display serif is 600 wherever it appears, so the two are one recipe.
      return !/\bfont-semibold\b/.test(cls);
    },
    hint: "the display serif is 600 everywhere: pair `font-display` with `font-semibold`",
  },
];

/**
 * The opening tags in a file, with `>` inside `{…}` and inside quotes skipped.
 *
 * Intrinsic elements only: a component's name starts uppercase, and a
 * `<Dialog onClick={…}>` hands the handler to whatever renders it, where the
 * cursor belongs to that element's own class list.
 *
 * The cursor rule cannot be a flat regex: an `onClick` is usually an arrow
 * function, and the arrow's `>` would end `/<div\b[^>]*>/` before the
 * `className` that answers the rule.
 */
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

/**
 * The rules that read an *element*, not a class string.
 *
 * A flat regex over the file cannot tell a weighted `<strong>` from an
 * unweighted one, and the `h1` rule is about how many tags there are, not
 * whether. The cursor rule is the same shape: `onClick` and the `className`
 * that answers it live in one tag, and the handler's arrow contains the `>`
 * that would end a naive match. All three read the opening tag.
 */
const ELEMENT_RULES = [
  {
    id: "unweighted-strong",
    // Browsers render `<strong>` at 700, and 700 is retired: emphasis here is
    // 600. The tag is still the right one - a screen reader announces it as
    // emphasis - so the fix is to tell the weight, not to swap in a `span`.
    find(text) {
      return [...text.matchAll(/<strong\b[^>]*>/g)]
        .map((match) => match[0])
        .filter((tag) => !/\bfont-(?:medium|semibold|normal)\b/.test(tag));
    },
    hint: "`<strong>` renders at 700: add `font-semibold` (the ladder's 600) or use a `span`",
  },
  {
    id: "second-h1",
    // At most one *visible* `h1` per file, because a page has one and the file
    // that owns it is the page. The h1 itself usually comes from
    // `<SectionIntro level={1}>`, so most files have none and pass.
    // `sr-only` is exempt: the results dashboard's visible top is a sticky band,
    // and its hidden h1 is the outline's title rather than a second heading.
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
    // An `onClick` on a `div` is a promise the browser does not keep: without a
    // cursor it says the region is prose. `button`, `a`, `summary`, `select` and
    // the inputs get their hand from `globals.css` or the browser, so only the
    // elements with no native affordance are read. A `cursor-*` class — or an
    // inline `cursor:` — answers the rule: the drawer's scrim is click-to-dismiss
    // and says `cursor-default` on purpose. `onClickCapture` is delegation, not a
    // target, and does not match `\bonClick=`.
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

/** The hint for an id, whichever of the two lists it came from. */
const hintFor = (ruleId) =>
  [...RULES, ...ELEMENT_RULES].find((rule) => rule.id === ruleId)?.hint ?? "";

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

/** Every `className` value in a file, with `${…}` holes neutralised. */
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
    // Comments are prose about the old system, not uses of it: `_Heading`'s
    // docstring names `text-2xl md:text-3xl` to explain what it replaced.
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
