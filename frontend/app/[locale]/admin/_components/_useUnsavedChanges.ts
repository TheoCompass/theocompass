"use client";
import { useEffect } from "react";
export const UNSAVED_CHANGES_MESSAGE = "You have unsaved changes. Leave this page?";
let skipNextBeforeUnload = false;
export function allowConfirmedLeave(): void {
  skipNextBeforeUnload = true;
  window.setTimeout(() => {
    skipNextBeforeUnload = false;
  }, 1000);
}
export function useUnsavedChanges(
  dirty: boolean,
  message = UNSAVED_CHANGES_MESSAGE,
): void {
  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (skipNextBeforeUnload) {
        skipNextBeforeUnload = false;
        return;
      }
      event.preventDefault();
      event.returnValue = message;
      return message;
    }
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const href = anchor.getAttribute("href");
      if (href === null || href.startsWith("#") || href.startsWith("mailto:")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search &&
        url.hash === window.location.hash
      ) {
        return;
      }
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, message]);
}
