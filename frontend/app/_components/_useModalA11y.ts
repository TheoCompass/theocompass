"use client";

import { useEffect, type KeyboardEvent, type RefObject } from "react";

/**
 * The behaviour every modal in the app shares.
 *
 * It was written once inside `_Dialog` and copied nowhere, which is why the one
 * other modal-ish thing - the phone drawer - had no focus handling at all: it
 * closed on Escape, and a keyboard user could tab straight past the sheet into
 * the page behind the scrim.
 *
 * What is here, once:
 *
 *   - Escape closes (and a control that consumes Escape first wins, via
 *     `defaultPrevented`)
 *   - focus moves into the panel on open and returns to the trigger on close
 *   - body scroll is frozen, so a phone does not scroll the page under the sheet
 *   - Tab cycles inside the panel
 *   - `document.body.dataset.dialogOpen` marks "a modal is up" for the quiz,
 *     which binds 1-4, Enter, N, S and H on `window` and would otherwise tick an
 *     answer behind the scrim
 */

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let openModalCount = 0;

export function isAnyDialogOpen(): boolean {
  return document.body.dataset.dialogOpen === "true";
}

export function useModalA11y({
  open,
  onClose,
  panelRef,
  initialFocusRef,
  lockScroll = true,
}: {
  open: boolean;
  onClose: () => void;
  panelRef: RefObject<HTMLElement | null>;
  /** Where focus lands on open. Defaults to the first focusable element. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  lockScroll?: boolean;
}): { trapTab: (event: KeyboardEvent<HTMLElement>) => void } {
  useEffect(() => {
    if (!open) return;

    const trigger = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    if (lockScroll) document.body.style.overflow = "hidden";
    openModalCount += 1;
    document.body.dataset.dialogOpen = "true";

    // Browsers disagree about when the node is focusable after mount; a frame is
    // enough, and avoids focusing inside a panel that has not painted yet.
    const frame = window.requestAnimationFrame(() => {
      const target =
        initialFocusRef?.current ?? panelRef.current?.querySelector<HTMLElement>(FOCUSABLE);
      (target ?? panelRef.current)?.focus();
    });

    return () => {
      window.cancelAnimationFrame(frame);
      if (lockScroll) document.body.style.overflow = previousOverflow;
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) delete document.body.dataset.dialogOpen;
      trigger?.focus?.();
    };
  }, [open, initialFocusRef, panelRef, lockScroll]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      // `defaultPrevented` lets an inner control (a field that consumes Escape
      // to collapse itself) win without racing the listener order.
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // `onClose` is usually an inline arrow, so this effect re-subscribes on a
    // re-render of the caller. One listener, six lines of setup: cheaper than a
    // ref that the compiler forbids writing during render.
  }, [open, onClose]);

  /** Keep Tab inside: the page behind is still in the tab order otherwise. */
  const trapTab = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Tab") return;
    const focusable = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
    if (!focusable || focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return { trapTab };
}
