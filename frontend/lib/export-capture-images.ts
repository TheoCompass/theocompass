import { absoluteUrl, toBase64 } from "./export-capture-shared.ts";
const imageDataCache = new Map<string, Promise<string | null>>();
async function imageDataUrl(url: string): Promise<string | null> {
  const cached = imageDataCache.get(url);
  if (cached) return cached;
  const pending = (async () => {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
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
export async function exportImageDataUris(element: HTMLElement): Promise<Map<string, string>> {
  const sources = new Map<string, string>();
  for (const image of Array.from(element.querySelectorAll("img"))) {
    const src = image.getAttribute("src");
    if (!src || src.startsWith("data:")) continue;
    sources.set(src, absoluteUrl(src));
  }
  if (sources.size === 0) return new Map();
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
    inlined.set(url, dataUrl);
  }
  await Promise.all(
    Array.from(new Set(inlined.values()), (dataUrl) => {
      const probe = new Image();
      probe.src = dataUrl;
      return probe.decode().catch(() => {});
    })
  );
  return inlined;
}
