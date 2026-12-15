import html2canvas from "html2canvas-pro";

/**
 * One capture path for all three downloads.
 *
 * `html2canvas-pro` ships two renderers, and only one of them draws HTML in
 * every engine a report is downloaded in.
 *
 * The `<foreignObject>` renderer serialises the cloned element into an SVG,
 * loads it through an `<img>` and lets the browser paint it (`:8985`, `:14069`).
 * Where it works it is a photograph of the page. It does not work in WebKit,
 * which will not paint HTML inside a `<foreignObject>` that arrived through an
 * `<img>`, and it does not fail either: the `<img>` load event fires, the canvas
 * stays flat white, and the download is a blank sheet with nothing in the
 * console to say so. Every report downloaded on Safari or on a phone came from
 * the fallback anyway, so this file asks for the context renderer directly -
 * one code path, one picture, in every browser.
 *
 * This file used to ask that renderer for one CSS pixel per pixel, because at
 * `scale: 2` it printed the report's fingerprint rails wrong. The rails are a
 * gradient and a contact shadow, and the two distortions both landed on them -
 * and both were *2.0.2's* bugs, not properties of a raster:
 *
 * - `shadowOffset`/`shadowBlur` were assigned straight from CSS without
 *   multiplying by the capture scale (`2.0.2:9619-9622`), while canvas shadows
 *   ignore the transformation matrix. At `scale: 2` every shadow printed at half
 *   size: the knob's contact drop tightened to a rim and the disc melted into the
 *   rod it stands on, which is the one relationship the rail design relies on.
 * - Text was drawn at `bounds.top + fontSize` (`2.0.2:8769`, `:9081`, `:9097`)
 *   instead of on a measured baseline, so type sat a fraction high and word
 *   spacing came out of `fillText` rather than the font's own metrics.
 *
 * 2.6.6 fixes both at the source: canvas shadow and filter metrics are scaled to
 * device space (`:12391-12393`, "scale canvas shadow and filter metrics to device
 * space"), the baseline is measured per font string (`:11367`, which is the fix
 * for webfont text sitting out of its box), and the mask anchoring that printed
 * this report's `.rail-slot` recess - an inset `box-shadow` - inverted is part of
 * the same pass. So `PREFERRED_SCALE` below is the reader's own resolution again,
 * and it is the resolution that makes the difference: at 1:1 a 960px frame is a
 * 1920px file being upscaled by every retina screen that opens it.
 *
 * One surface is still rasterised at CSS resolution, and it is worth knowing
 * which: linear-gradient backgrounds are painted into a canvas sized in CSS
 * pixels (`:11656`) and only then composited through the scaled context, so a 2x
 * file keeps one colour per CSS pixel of every ramp. On the rails - 8px tall,
 * four stops across a 200px half-track - the steepest leg (blue to red over 70px)
 * moves about 2.3 levels of red per CSS pixel, under what an eye reads as
 * stepping on a band that thin. Everything else a report is made of - type,
 * rules, radii, the knob and its shadow - is drawn in device space at 2x.
 *
 * The context renderer also reads its CSS out of the *clone*, which is the
 * second way a capture can print wrong: everything the clone knows about style
 * - the stylesheets, the `@font-face` blocks, the `<base href>` the cloner
 * inserts for the masthead logo - lives in `<head>`, so a clone with `<head>`
 * pruned prints default serif on white. `ignoreElements` below keeps it for
 * exactly that reason.
 *
 * What neither renderer can decide for us is *what to draw*. Asked for no
 * `width`/`height`, the library crops to the clone's own document size and only
 * then lets an explicit option override it (`:14563-14564`) - so the default is
 * the whole results view, several thousand pixels of dashboard under and beside a
 * 960px report. On a phone that clone is past every canvas limit iOS enforces, so
 * the download arrived as a blank sheet; on a desktop it was simply a
 * ~2880 x 16000 raster of the page with the report at the top of it, which is
 * both the slowness and the "artifacts". `captureExport` therefore crops to the
 * frame's own box - and asks the renderer for that box instead of measuring it
 * first.
 *
 * That last distinction is the whole of the mobile footer bug. The crop is read
 * out of the *clone* (`parseBounds`, `:635`) into `x`/`y`/`width`/`height`, and
 * every container is then painted only inside `new Bounds(x, y, width, height)`
 * (`:13413`). Measuring the frame on the page and handing those numbers over
 * therefore crops one layout to another layout's size - and the differences
 * between the two all run the same way, with the clone taller, which puts the
 * footer, being last, past the bottom edge:
 *
 * - the clone is laid out against `windowWidth`, a viewport we choose, while the
 *   page resolves its media queries against the device's (`:8110`);
 * - the clone's boxes are measured in whatever face has arrived by parse time.
 *   The library awaits `documentClone.fonts.ready` and *then* calls `onclone`
 *   (`:8381`, `:8387`), so the `@font-face` block this file injects is outside
 *   that wait, and fallback metrics wrap a line somewhere else;
 * - on WebKit the clone may not hold the scroll position it was given, and the
 *   library compensates by moving the origin it reports bounds against
 *   (`:8388-8392`) - a compensation that only works if `x`/`y` stay the
 *   library's to compute.
 *
 * Unset, the crop and the content are the same measurement, so nothing can be cut
 * whatever moved. `windowWidth` is pinned to the frame for the same reason: the
 * clone is the report, not a photograph of the screen that asked for it.
 */

/**
 * Two device pixels per CSS pixel.
 *
 * The resolution a retina laptop or a phone actually paints this report at, so a
 * file captured here is as sharp on the reader's screen as the panel they
 * exported it from. It is also the scale at which the fingerprint rails keep the
 * relationship the design is built on - a 16px knob standing clear of the rod,
 * not melting into it - now that 2.6.6 scales shadows to device space.
 */
const PREFERRED_SCALE = 2;

/**
 * The largest canvas a phone will allocate.
 *
 * iOS Safari declines a canvas past 4096px on either side, or past 16.7M pixels
 * of area, and a declined canvas is not an error - it is a blank one. The
 * fingerprint report is nowhere near either ceiling at two device pixels per CSS
 * pixel (a 960 x 1800 frame prints 1920 x 3600), but the labels report grows with
 * the number of labels, and a frame past these lines has no full-resolution
 * option: `captureScale` steps back to the largest scale that fits rather than
 * letting a long report rasterise into nothing.
 */
const MAX_CANVAS_SIDE = 4096;
const MAX_CANVAS_AREA = 16_777_216;

/**
 * The scale this frame can be captured at, from its own CSS box.
 *
 * Read from the box and not from `window.devicePixelRatio`: the file a reader
 * downloads must not depend on the screen they happened to click it on, so the
 * same report exports at the same size from a phone and from a desktop. Two
 * decimals because the library takes any positive number (`:330-341`) and a
 * ceiling rarely divides the frame evenly.
 */
function captureScale(width: number, height: number): number {
  const bySide = MAX_CANVAS_SIDE / Math.max(width, height);
  const byArea = Math.sqrt(MAX_CANVAS_AREA / (width * height));
  const scale = Math.min(PREFERRED_SCALE, bySide, byArea);
  // A frame too large even for 1:1 has no scale that fits, and 1 is the floor at
  // which the download is still a report rather than a shrug.
  return scale >= 1 ? Math.floor(scale * 100) / 100 : 1;
}

/**
 * Whether a rendered canvas came back one flat colour.
 *
 * A report always carries ink - headings, rules, the rails - so a flat 24x24
 * downscale of a capture composited over white means nothing was drawn: the
 * frame was not laid out, or an `ignoreElements` predicate pruned the wrong
 * branch of the tree. Nothing else reports it - the download is simply a blank
 * sheet in the downloads folder - so the capture checks. Reading the probe back
 * throws on a tainted canvas (an image the export could not inline), which is
 * never blank in this sense, so the guard steps aside there rather than
 * mistaking it for a failure.
 */
function isBlank(canvas: HTMLCanvasElement): boolean {
  try {
    const probe = document.createElement("canvas");
    probe.width = 24;
    probe.height = 24;
    const context = probe.getContext("2d", { willReadFrequently: true });
    if (!context) return false;
    context.drawImage(canvas, 0, 0, probe.width, probe.height);
    const { data } = context.getImageData(0, 0, probe.width, probe.height);
    for (let i = 4; i < data.length; i += 4) {
      if (data[i] !== data[0] || data[i + 1] !== data[1] || data[i + 2] !== data[2]) return false;
    }
    return true;
  } catch {
    return false;
  }
}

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

  // The renderer reads the clone's images out of a `Promise`-keyed cache, and a
  // nested data URI is not decoded until something draws it. Decoding them here
  // takes that race out of the picture: the mark is in the one paint the canvas
  // gets, however the renderer scheduled it.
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
 * Pin the report's serif text to the optical size the canvas actually paints.
 *
 * Safari lays the DOM out at the optical size `font-optical-sizing: auto`
 * picks for each font size (opsz 26 for a display heading), but paints and
 * measures canvas text at the face's default instance (a much wider, heavier
 * text cut). The renderer reads every word's position from the clone's boxes
 * and then draws the word with `fillText`, so at 600 weight a word painted
 * wider than its box slides into the next space - "Church of England" exports
 * as "ChurchofEngland". Chromium paints both from the same auto instance and
 * never shows it.
 *
 * The mismatch is measurable before a single pixel is drawn: compare the
 * canvas's width for a serif probe against a span in the clone. When the
 * canvas is wider (and only then), find the opsz value whose layout width
 * matches the canvas and pin every serif element in the clone to it. The
 * clone then wraps and positions words exactly as the canvas paints them, on
 * any engine. Desktops take the early return.
 */
function pinSerifToCanvasOpticalSize(
  clonedDocument: Document,
  clonedElement: HTMLElement
): void {
  const view = clonedDocument.defaultView;
  const context = document.createElement("canvas").getContext("2d");
  if (!view || !context) return;

  const serif = Array.from(clonedElement.querySelectorAll<HTMLElement>("*")).filter((node) =>
    view.getComputedStyle(node).fontFamily.includes("Source Serif 4")
  );
  if (serif.length === 0) return;

  // A string long enough that a few percent of optical-size difference is
  // unmistakably wider than layout rounding or hinting noise.
  const sample = "Church of England (Anglicanism) — The quick brown fox jumps over the lazy dog";
  const font = '600 26px "Source Serif 4"';
  context.font = font;
  const painted = context.measureText(sample).width;

  const probe = clonedDocument.createElement("span");
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  probe.style.whiteSpace = "nowrap";
  probe.style.font = font;
  probe.textContent = sample;
  clonedElement.appendChild(probe);
  const laidOut = probe.getBoundingClientRect().width;

  if (!(laidOut > 0) || painted <= laidOut * 1.01) {
    probe.remove();
    return;
  }

  // Source Serif 4's optical-size axis runs 8 (text) to 60 (display). Width
  // falls as the value rises, so a binary search over the integers lands on
  // the instance the canvas used.
  let low = 8;
  let high = 60;
  let best = -1;
  let bestDiff = Infinity;
  while (low <= high) {
    const mid = (low + high) >> 1;
    probe.style.fontVariationSettings = `"opsz" ${mid}`;
    const width = probe.getBoundingClientRect().width;
    const diff = Math.abs(width - painted);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = mid;
    }
    if (width > painted) low = mid + 1;
    else high = mid - 1;
  }
  probe.remove();
  if (best < 0 || bestDiff > painted * 0.01) return;

  for (const node of serif) {
    node.style.fontVariationSettings = `"opsz" ${best}`;
  }
  console.warn(
    `Export canvas paints the serif face at opsz ${best} while the page lays it out at a larger optical size; pinned the clone to the painted instance`
  );
}

/**
 * Rasterise one export frame into a canvas the size of the frame.
 *
 * The frame lays itself out at the document origin (`_ExportFrame`), which is
 * what lets a capture happen at all: the renderer measures the cloned tree in
 * document coordinates and translates the canvas by `-x`/`-y`, so a frame parked
 * at `left: -9999px` is measured 9999px outside the box it was given and the
 * capture comes back empty. The frame's own box is still not *passed in* - the
 * crop is the clone's box, measured by the library (`:635`, `:14561-14564`), for
 * the reasons the header gives. The page's box is read here for two other jobs
 * only: the scale, and refusing to capture a frame that is not laid out.
 * `scrollX`/`scrollY` stay zeroed because they are the clone's starting viewport,
 * not the reader's.
 */
export async function captureExport(element: HTMLElement): Promise<HTMLCanvasElement> {
  // Both rewrites are prepared before the clone exists: the fetches overlap each
  // other and the capture, and `onclone` stays a short mutation of a subtree that
  // exists only for the duration of one call.
  const [fontCss, images] = await Promise.all([
    exportFontFaceCss(element).catch(() => ""),
    exportImageDataUris(element).catch(() => new Map<string, string>()),
  ]);

  // The frame as the *page* laid it out. Only the scale comes from this.
  const box = element.getBoundingClientRect();
  const width = Math.ceil(box.width);
  const height = Math.ceil(box.height);
  if (width <= 0 || height <= 0) {
    // A frame that is not laid out captures as a 0x0 canvas, and the library
    // reports that several frames later as a generic failure.
    throw new Error(`Export frame has no box to capture (${width}x${height})`);
  }

  // Two device pixels per CSS pixel wherever the canvas ceilings allow it. A
  // long report that cannot have that is printed whole at a lower scale, which
  // is a legible file; the alternative was a blank one.
  const scale = captureScale(width, height);
  if (scale < PREFERRED_SCALE) {
    console.warn(
      `Export frame is ${width}x${height}; capturing at ${scale}x to stay inside a phone's canvas`
    );
  }

  const head = element.ownerDocument.head;
  const canvas = await html2canvas(element, {
    scale,
    useCORS: true,
    backgroundColor: "#ffffff",
    // No `x`, `y`, `width` or `height`: the crop is the clone's own box, so it
    // cannot disagree with the layout it is cutting. Passing the page's numbers
    // here is what printed the footer past the bottom edge of a phone's PNG.
    //
    // The clone still starts at the top of the document rather than wherever the
    // reader has scrolled to on a page the report is only one part of.
    scrollX: 0,
    scrollY: 0,
    // The clone's viewport, which decides every media query in the report and
    // nothing else. Pinned to the frame on both axes, so the same report exports
    // identically from a phone and from a desktop: inheriting the device's window
    // laid the 960px report out against a 1440px viewport on a laptop and a 960px
    // one on a phone, i.e. as two different pictures of one report.
    windowWidth: width,
    windowHeight: height,
    // Nothing outside the frame's own branch of the tree is worth cloning: every
    // node kept is a style read and a layout box, and without this the capture
    // pays that for the entire results view - chart cards, feedback form,
    // footer - to photograph the 960px report at the top.
    //
    // `<head>` is kept even though it is nowhere near that branch, because the
    // context renderer reads CSS out of the clone: every stylesheet, every
    // `@font-face` and the `<base href>` the cloner inserts for the masthead logo
    // live in there. Pruned, the whole report printed as default serif on white.
    ignoreElements: (node: Element) =>
      !(
        node === element ||
        node.contains(element) ||
        element.contains(node) ||
        head.contains(node)
      ),
    onclone: async (clonedDocument, clonedElement) => {
      if (fontCss) {
        // Inside the captured element rather than the cloned `<head>`: the clone
        // measures and draws type in its own document, and these are data URIs,
        // so the text wraps and prints the same without waiting on a font
        // request that document never made.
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

      // The faces injected above are the one set the library never waited for:
      // it awaits the clone's own `fonts.ready` *before* it calls this (`:8381`,
      // `:8387`). Glyphs are drawn in the page's document, which always has its
      // fonts, but every element's *box* is read out of the clone - so a report
      // parsed in the fallback face is a report cropped to fallback metrics.
      // Awaiting here costs one layout and takes the guess out of it; the library
      // awaits what this returns (`:8387`), which is why it is async.
      await clonedDocument.fonts.ready;
      pinSerifToCanvasOpticalSize(clonedDocument, clonedElement);

      const clonedHeight = Math.ceil(clonedElement.getBoundingClientRect().height);
      if (Math.abs(clonedHeight - height) > 2) {
        // Not a failure any more - the crop follows the clone - but this is the
        // one place a report can be laid out differently from the panel it was
        // exported from, so it is worth naming rather than discovering in a PNG.
        console.warn(
          `Export clone is ${clonedHeight}px tall against the page's ${height}px; the report was laid out differently from the panel`
        );
      }
    },
  });

  if (canvas.width <= 0 || canvas.height <= 0) {
    // Handing a 0x0 canvas to the download path produces an empty file, which
    // reads as a broken product rather than as a failed capture.
    throw new Error(`Export capture came back ${canvas.width}x${canvas.height}`);
  }
  if (
    canvas.width > MAX_CANVAS_SIDE ||
    canvas.height > MAX_CANVAS_SIDE ||
    canvas.width * canvas.height > MAX_CANVAS_AREA
  ) {
    // Only reachable if the clone outgrew the box the scale was chosen from, and
    // then only by a little. Said out loud because a canvas past these lines is a
    // blank sheet on iOS rather than a large file.
    console.warn(
      `Export capture is ${canvas.width}x${canvas.height}, past the ${MAX_CANVAS_SIDE}px a phone will allocate`
    );
  }
  if (isBlank(canvas)) {
    // A blank sheet downloads like any other file, so it is worth saying out
    // loud. Nothing here can retry it: the renderer is the only one every engine
    // has, so a flat canvas means the frame itself was empty.
    console.warn(`Export capture drew nothing (${canvas.width}x${canvas.height})`);
  }
  return canvas;
}
