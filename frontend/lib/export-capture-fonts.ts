import { absoluteUrl, toBase64 } from "./export-capture-shared.ts";
const FONT_MIME: Record<string, string> = {
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  otf: "font/otf",
};
const FONT_URL = /url\((?:"|')?([^"')]+)(?:"|')?\)/g;
const fontFileCache = new Map<string, Promise<string | null>>();
function fontDataUrl(url: string, sheetHref: string | null): Promise<string | null> {
  const absolute = absoluteUrl(url, sheetHref ?? document.baseURI);
  const cached = fontFileCache.get(absolute);
  if (cached) return cached;
  const pending = (async () => {
    try {
      const response = await fetch(absolute);
      if (!response.ok) return null;
      const extension = new URL(absolute).pathname.split(".").pop()?.toLowerCase() ?? "";
      const mime = FONT_MIME[extension] ?? "application/octet-stream";
      return `data:${mime};base64,${toBase64(await response.arrayBuffer())}`;
    } catch {
      return null;
    }
  })();
  fontFileCache.set(absolute, pending);
  return pending;
}
interface FontFaceRule {
  cssText: string;
  sheetHref: string | null;
}
function collectFontFaceRules(): FontFaceRule[] {
  const found: FontFaceRule[] = [];
  const visit = (rules: CSSRuleList, sheetHref: string | null) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSFontFaceRule) {
        found.push({ cssText: rule.cssText, sheetHref });
        continue;
      }
      const nested = (rule as CSSGroupingRule).cssRules;
      if (nested) visit(nested, sheetHref);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList | null = null;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    if (rules) visit(rules, sheet.href);
  }
  return found;
}
function unicodeRange(rule: string): Array<[number, number]> | null {
  const declaration = /unicode-range:\s*([^;}]*)/i.exec(rule);
  if (!declaration) return null;
  const ranges: Array<[number, number]> = [];
  for (const token of declaration[1].split(",")) {
    const match = /U\+([0-9a-f?]{1,6})(?:-([0-9a-f]{1,6}))?/i.exec(token.trim());
    if (!match) continue;
    const [, start, end] = match;
    if (start.includes("?")) {
      ranges.push([
        parseInt(start.replace(/\?/g, "0"), 16),
        parseInt(start.replace(/\?/g, "F"), 16),
      ]);
      continue;
    }
    const from = parseInt(start, 16);
    ranges.push([from, end ? parseInt(end, 16) : from]);
  }
  return ranges;
}
function coversAny(rule: FontFaceRule, codepoints: Set<number>): boolean {
  const ranges = unicodeRange(rule.cssText);
  if (!ranges) return true;
  for (const point of codepoints) {
    for (const [from, to] of ranges) {
      if (point >= from && point <= to) return true;
    }
  }
  return false;
}
export async function exportFontFaceCss(element: HTMLElement): Promise<string> {
  const codepoints = new Set(
    Array.from(element.textContent ?? "", (char) => char.codePointAt(0) ?? 0)
  );
  const rules = collectFontFaceRules().filter((rule) => coversAny(rule, codepoints));
  if (rules.length === 0) return "";
  const inlined = new Map<string, string>();
  await Promise.all(
    rules.flatMap((rule) =>
      Array.from(rule.cssText.matchAll(FONT_URL), ([, url]) =>
        fontDataUrl(url, rule.sheetHref).then((dataUrl) => {
          if (dataUrl) inlined.set(url, dataUrl);
        })
      )
    )
  );
  return rules
    .map((rule) =>
      rule.cssText.replace(FONT_URL, (match, url: string) => {
        const dataUrl = inlined.get(url);
        return dataUrl ? `url("${dataUrl}")` : match;
      })
    )
    .join("\n");
}
