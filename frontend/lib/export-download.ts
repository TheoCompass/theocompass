/**
 * Hand a canvas to the reader as a PNG file.
 *
 * All three downloads used to end at `canvas.toDataURL()` and an `<a href>`
 * pointing at the string. That is the slowest step of the export - a
 * 1920x2600 report is a ~20MB base64 string built on the main thread, while the
 * click that should have started the download waits - and on iOS Safari it is
 * the step that does nothing at all: a `data:` URL on a `download` anchor is
 * refused, so the file never reaches the device and the button looks broken.
 *
 * A `Blob` fixes both. `toBlob` encodes off the critical path, and the anchor
 * gets a `blob:` URL, which every engine that has a `download` attribute
 * accepts (Safari from 13). The URL is revoked on a timer rather than straight
 * after the click: the browser reads it after `click()` returns, and revoking
 * too early leaves a 0-byte file, which is the same bug in a different hat.
 *
 * One escape hatch, for the in-app webviews that ship `navigator.share` but no
 * download attribute: share the file instead of dropping it on the floor.
 */
export async function downloadCanvas(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  const blob = await toBlob(canvas);

  const file = new File([blob], filename, { type: "image/png" });
  if (!("download" in HTMLAnchorElement.prototype) && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] });
    return;
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  // Firefox only follows the click on an anchor that is in the document.
  document.body.append(link);
  link.click();
  link.remove();
  // Long enough for a slow device to have read it, short enough not to leak.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      // `null` is the encoder declining - a canvas past what the device can
      // encode, or a tainted one. Rejecting reports "the download failed"
      // instead of writing an empty file.
      if (blob) resolve(blob);
      else reject(new Error("Canvas could not be encoded as a PNG"));
    }, "image/png");
  });
}
