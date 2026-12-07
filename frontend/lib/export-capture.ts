import html2canvas from "html2canvas-pro";

/**
 * One capture path for all three downloads.
 *
 * `html2canvas-pro` ships two renderers, and the difference is the difference
 * between a photograph of the page and a redrawing of it.
 *
 * The default renderer parses the cloned tree and repaints it with the 2D
 * context. Two of its habits made every downloaded PNG look worse than the page
 * it came from, and both landed on this report's fingerprint rails, which are
 * nothing but a gradient and a contact shadow:
 *
 * - Background gradients are rasterised into an offscreen canvas sized in *CSS*
 *   pixels (`dist/html2canvas-pro.js:8126`) and only then composited through a
 *   context that is scaled. A 2x capture therefore keeps one colour per CSS
 *   pixel of every ramp - half the colour resolution the browser showed - so
 *   short rails and the blue-to-red leg print visibly stepped.
 * - `shadowOffset`/`shadowBlur`/spread are assigned straight from CSS without
 *   multiplying by the capture scale (`:9625-9630`), while canvas shadows
 *   ignore the transformation matrix. At `scale: 2` every shadow prints at half
 *   size: the knob's contact drop tightens to a rim and the disc melts into the
 *   rod it stands on, which is the one relationship the rail design relies on.
 *
 * The second renderer serialises the cloned element into an SVG
 * `<foreignObject>` and lets the browser draw it (`:9699`, `:10942`), so
 * gradients dither, shadows blur and type antialiases exactly as they do on
 * screen. `foreignObjectRendering: true` is what we ask for here.
 *
 * Its real catch: the SVG is loaded through an `<img>`, and from there browsers
 * fetch *no* subresource at all - the document's base URL is the `data:` URL it
 * came from, and nested requests are refused on top of that. Everything the
 * report needs to fetch therefore has to be inside the serialisation already,
 * and two things need it:
 *
 * - Type. `next/font` self-hosts its files, so a naive capture printed in the
 *   fallback face. `exportFontFaceCss` rewrites the faces this report's text can
 *   reach into `data:` URIs.
 * - The masthead logo. `inlineImages` sounds like it covers `<img>`, but in this
 *   fork it only inlines `<canvas>` (`:6725`), so the cloner hands over a
 *   verbatim `src="/logo.png"` that cannot resolve - a hole in the masthead,
 *   silently, which is what the last release of this bug looked like.
 *   `exportImageDataUris` fetches every `<img>` up front and swaps it in.
 *
 * Both land through `onclone`, inside the captured subtree: the only place a
 * change can be made and still travel with the serialisation. Neither costs
 * anything on the fallback path, where the context renderer fetches images and
 * fonts itself.
 *
 * The escape hatch is one boolean: set `foreignObjectRendering` to false and all
 * three downloads return to the context renderer, defects included.
 */
export const EXPORT_SCALE = 2;

/** Media types for the font formats `next/font` emits, for the data URIs. */
const FONT_MIME: Record<string, string> = {
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  otf: "font/otf",
};

/** Matches the `url(...)` of an `@font-face` `src`, quotes and all. */
const FONT_URL = /url\((?:"|')?([^"')]+)(?:"|')?\)/g;

/**
 * Font files already turned into data URIs, keyed by absolute URL. Two clicks on
 * two download buttons must not refetch the same file, and a failed fetch is
 * cached as `null` rather than retried on every click.
 */
const fontFileCache = new Map<string, Promise<string | null>>();

function toBase64(bytes: ArrayBuffer): string {
  // `btoa` takes a binary string, and spreading a 100KB font into
  // `String.fromCharCode` overflows the argument limit, so this goes in slices.
  const view = new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < view.length; i += 0x8000) {
    binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * An absolute URL for a `url(...)` or `src` value, resolved against `base`.
 *
 * A value that already carries a scheme - `data:`, `blob:`, `http(s):` - is
 * returned untouched, which is what stops the font inliner from re-resolving the
 * data URIs it has already built.
 */
function absoluteUrl(url: string, base: string = document.baseURI): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
  return new URL(url, base).href;
}

/**
 * Resolve a `src` URL from an `@font-face` rule to something `fetch` can call.
 *
 * The serialised `cssText` may or may not already be absolute, depending on the
 * engine, and the ones that keep it relative keep it relative to the *stylesheet*
 * - `/_next/static/chunks/*.css` - not to the page. Resolving against the page
 * would ask for `/static/media/...` and 404 every face.
 */
function resolveFontUrl(url: string, sheetHref: string | null): string {
  return absoluteUrl(url, sheetHref ?? document.baseURI);
}

function fontDataUrl(url: string, sheetHref: string | null): Promise<string | null> {
  const absolute = resolveFontUrl(url, sheetHref);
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
      // A face that cannot be fetched stays a URL, i.e. it falls back the way it
      // would have without any of this. Not worth failing a download over.
      return null;
    }
  })();

  fontFileCache.set(absolute, pending);
  return pending;
}

interface FontFaceRule {
  /** The rule as the CSSOM serialised it. */
  cssText: string;
  /** The stylesheet's own URL, for resolving a `src` left relative. */
  sheetHref: string | null;
}

/**
 * Every `@font-face` rule in the document, with the sheet it came from.
 *
 * Read out of the CSSOM rather than by walking `document.fonts`: a `FontFace`
 * exposes the family and the status but not the `unicode-range` and
 * `size-adjust` that `next/font` puts on its fallback faces, and an inlined copy
 * without them sets different metrics from the one on screen.
 */
function collectFontFaceRules(): FontFaceRule[] {
  const found: FontFaceRule[] = [];

  const visit = (rules: CSSRuleList, sheetHref: string | null) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSFontFaceRule) {
        found.push({ cssText: rule.cssText, sheetHref });
        continue;
      }
      // `next/font` emits them at the top level today, but a `@media` or
      // `@layer` wrapper is legal and would otherwise cost the page its fonts.
      const nested = (rule as CSSGroupingRule).cssRules;
      if (nested) visit(nested, sheetHref);
    }
  };

  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList | null = null;
    try {
      rules = sheet.cssRules;
    } catch {
      // A cross-origin sheet cannot be read, and the throw would abort the whole
      // capture. Ours are same-origin; anything else keeps its plain URL.
      continue;
    }
    if (rules) visit(rules, sheet.href);
  }

  return found;
}

/**
 * The codepoints a rule claims, or `null` when it claims every one.
 *
 * `next/font` ships one file per subset - latin, latin-ext, greek, cyrillic,
 * vietnamese - and the whole set is 780KB, which is a network round trip and a
 * megabyte of base64 inside the SVG for a report that is English. This reads the
 * `unicode-range` back so only the faces this report can actually paint travel.
 */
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

/**
 * Data-URI `@font-face` rules for the faces `element`'s text can be painted in.
 * Built per capture - the text differs between the three reports - while the
 * downloaded bytes are cached by `fontDataUrl`.
 */
export async function exportFontFaceCss(element: HTMLElement): Promise<string> {
  // `textContent`, not `innerText`: the report's copy is in the tree whether or
  // not it is laid out, and a hidden glyph still needs its face.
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

/**
 * Images already turned into data URIs, keyed by absolute URL. The masthead logo
 * is the only `<img>` a report carries, but the three downloads run the same
 * capture and must not each refetch it; a failed fetch is cached as `null` for
 * the same reason it is in `fontFileCache`.
 */
const imageDataCache = new Map<string, Promise<string | null>>();

async function imageDataUrl(url: string): Promise<string | null> {
  const cached = imageDataCache.get(url);
  if (cached) return cached;

  const pending = (async () => {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      // The response's own type, not the file extension: the masthead mark is a
      // PNG today, and what it becomes tomorrow is not this function's business.
      const mime =
        response.headers.get("content-type")?.split(";")[0] || "application/octet-stream";
      return `data:${mime};base64,${toBase64(await response.arrayBuffer())}`;
    } catch {
      return null;
    }
  })();

  imageDataCache.set(url, pending);
  return pending;
}

/**
 * Data URIs for every `<img>` in `element`, keyed by the `src` it is written with
 * and, for the cloner's rewrite, by that URL's absolute form.
 *
 * A missing face still prints and still reads; a missing mark prints as an empty
 * box and reads as a broken product, so a source that cannot be fetched is
 * reported here rather than swallowed. That is the difference between this
 * function and the font path, and the reason the hole this fixes shipped twice.
 */
async function exportImageDataUris(element: HTMLElement): Promise<Map<string, string>> {
  const sources = new Map<string, string>();
  for (const image of Array.from(element.querySelectorAll("img"))) {
    const src = image.getAttribute("src");
    // Already inline: nothing to fetch, and rewriting it would only copy it.
    if (!src || src.startsWith("data:")) continue;
    sources.set(src, absoluteUrl(src));
  }
  if (sources.size === 0) return new Map();

  // One report shows one logo, but two rows pointing at the same file are one
  // download, so the absolute URLs are deduplicated before the fetch.
  const absolute = Array.from(new Set(sources.values()));
  const dataUrls = await Promise.all(absolute.map(imageDataUrl));
  const byAbsolute = new Map(absolute.map((url, index) => [url, dataUrls[index]]));

  const inlined = new Map<string, string>();
  for (const [src, url] of sources) {
    const dataUrl = byAbsolute.get(url);
    if (!dataUrl) {
      console.warn(`Export capture could not inline ${url}; it will print as an empty box`);
      continue;
    }
    inlined.set(src, dataUrl);
    // `createElementClone` rewrites `src` to `currentSrc` when a `srcset` picked
    // something else - an absolute URL - so that key has to resolve too.
    inlined.set(url, dataUrl);
  }

  // `loadSerializedSVG` resolves on the SVG `<img>`'s load event, and the nested
  // data URIs have to be decoded by then or the mark is a hole in the one paint
  // the canvas gets. Decoding them here takes the race out of the picture.
  await Promise.all(
    Array.from(new Set(inlined.values()), (dataUrl) => {
      const probe = new Image();
      probe.src = dataUrl;
      return probe.decode().catch(() => {});
    })
  );

  return inlined;
}

/**
 * Rasterise one export frame at `EXPORT_SCALE` through the browser's own
 * renderer. Callers still own the off-screen-to-on-screen shuffle, because the
 * frame has to be laid out before either renderer can measure it.
 */
export async function captureExport(element: HTMLElement): Promise<HTMLCanvasElement> {
  // Both rewrites are prepared before the clone exists: the fetches overlap each
  // other and the capture, and `onclone` stays a synchronous mutation of a
  // subtree that exists only for the duration of one call.
  const [fontCss, images] = await Promise.all([
    exportFontFaceCss(element).catch(() => ""),
    exportImageDataUris(element).catch(() => new Map<string, string>()),
  ]);
  const shared = { scale: EXPORT_SCALE, useCORS: true, backgroundColor: "#ffffff" };

  try {
    return await html2canvas(element, {
      ...shared,
      foreignObjectRendering: true,
      onclone: (clonedDocument, clonedElement) => {
        if (fontCss) {
          // Inside the captured element, not the cloned `<head>`: only the
          // element's subtree is serialised into the `<foreignObject>`, so a rule
          // anywhere else is read by nothing.
          const style = clonedDocument.createElement("style");
          style.textContent = fontCss;
          clonedElement.insertBefore(style, clonedElement.firstChild);
        }
        for (const image of Array.from(clonedElement.querySelectorAll("img"))) {
          const src = image.getAttribute("src");
          // Matched by `src`, not by position, so a report that gains or loses an
          // image cannot shift every other one by a slot.
          const dataUrl = src ? images.get(src) ?? images.get(absoluteUrl(src)) : undefined;
          if (!dataUrl) continue;
          image.setAttribute("src", dataUrl);
          // A `srcset` would out-rank the swapped `src`. `unoptimized: true`
          // emits none today; the optimizer coming back must not reopen the hole.
          image.removeAttribute("srcset");
          image.removeAttribute("sizes");
        }
      },
    });
  } catch (error) {
    // A browser that cannot rasterise the serialised SVG rejects here, and a
    // rejected download is worse than a slightly softer one. The context
    // renderer is the pre-existing path: half-resolution ramps and half-size
    // shadows, but a file.
    console.warn("Export capture fell back to the context renderer", error);
    return html2canvas(element, shared);
  }
}
