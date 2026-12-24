export const PREFERRED_SCALE = 2;
export const MAX_CANVAS_SIDE = 4096;
export const MAX_CANVAS_AREA = 16_777_216;
export function captureScale(width: number, height: number): number {
  const bySide = MAX_CANVAS_SIDE / Math.max(width, height);
  const byArea = Math.sqrt(MAX_CANVAS_AREA / (width * height));
  const scale = Math.min(PREFERRED_SCALE, bySide, byArea);
  return scale >= 1 ? Math.floor(scale * 100) / 100 : 1;
}
export function isBlank(canvas: HTMLCanvasElement): boolean {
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
export function pinSerifToCanvasOpticalSize(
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
  for (const node of serif) node.style.fontVariationSettings = `"opsz" ${best}`;
  console.warn(
    `Export canvas paints the serif face at opsz ${best} while the page lays it out at a larger optical size; pinned the clone to the painted instance`
  );
}
