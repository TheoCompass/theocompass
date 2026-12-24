import html2canvas from "html2canvas-pro";
import { absoluteUrl } from "./export-capture-shared.ts";
import { exportFontFaceCss } from "./export-capture-fonts.ts";
import { exportImageDataUris } from "./export-capture-images.ts";
import {
  MAX_CANVAS_AREA,
  MAX_CANVAS_SIDE,
  PREFERRED_SCALE,
  captureScale,
  isBlank,
  pinSerifToCanvasOpticalSize,
} from "./export-capture-canvas.ts";
export { exportFontFaceCss };
export async function captureExport(element: HTMLElement): Promise<HTMLCanvasElement> {
  const [fontCss, images] = await Promise.all([
    exportFontFaceCss(element).catch(() => ""),
    exportImageDataUris(element).catch(() => new Map<string, string>()),
  ]);
  const box = element.getBoundingClientRect();
  const width = Math.ceil(box.width);
  const height = Math.ceil(box.height);
  if (width <= 0 || height <= 0) {
    throw new Error(`Export frame has no box to capture (${width}x${height})`);
  }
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
    scrollX: 0,
    scrollY: 0,
    windowWidth: width,
    windowHeight: height,
    ignoreElements: (node: Element) =>
      !(
        node === element ||
        node.contains(element) ||
        element.contains(node) ||
        head.contains(node)
      ),
    onclone: async (clonedDocument, clonedElement) => {
      if (fontCss) {
        const style = clonedDocument.createElement("style");
        style.textContent = fontCss;
        clonedElement.insertBefore(style, clonedElement.firstChild);
      }
      for (const image of Array.from(clonedElement.querySelectorAll("img"))) {
        const src = image.getAttribute("src");
        const dataUrl = src ? images.get(src) ?? images.get(absoluteUrl(src)) : undefined;
        if (!dataUrl) continue;
        image.setAttribute("src", dataUrl);
        image.removeAttribute("srcset");
        image.removeAttribute("sizes");
      }
      await clonedDocument.fonts.ready;
      pinSerifToCanvasOpticalSize(clonedDocument, clonedElement);
      const clonedHeight = Math.ceil(clonedElement.getBoundingClientRect().height);
      if (Math.abs(clonedHeight - height) > 2) {
        console.warn(
          `Export clone is ${clonedHeight}px tall against the page's ${height}px; the report was laid out differently from the panel`
        );
      }
    },
  });
  if (canvas.width <= 0 || canvas.height <= 0) {
    throw new Error(`Export capture came back ${canvas.width}x${canvas.height}`);
  }
  if (
    canvas.width > MAX_CANVAS_SIDE ||
    canvas.height > MAX_CANVAS_SIDE ||
    canvas.width * canvas.height > MAX_CANVAS_AREA
  ) {
    console.warn(
      `Export capture is ${canvas.width}x${canvas.height}, past the ${MAX_CANVAS_SIDE}px a phone will allocate`
    );
  }
  if (isBlank(canvas)) {
    console.warn(`Export capture drew nothing (${canvas.width}x${canvas.height})`);
  }
  return canvas;
}
