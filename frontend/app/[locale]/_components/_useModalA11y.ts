"use client";
import { useEffect, type KeyboardEvent, type RefObject } from "react";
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
    const isolated: { element: Element; wasInert: boolean; ariaHidden: string | null }[] = [];
    let node: Element | null = panelRef.current;
    while (node && node.parentElement && node !== document.body) {
      const parent: Element = node.parentElement;
      for (const sibling of Array.from(parent.children)) {
        if (sibling === node) continue;
        isolated.push({
          element: sibling,
          wasInert: sibling.hasAttribute("inert"),
          ariaHidden: sibling.getAttribute("aria-hidden"),
        });
        sibling.setAttribute("inert", "");
        sibling.setAttribute("aria-hidden", "true");
      }
      node = parent;
    }
    const frame = window.requestAnimationFrame(() => {
      const target =
        initialFocusRef?.current ?? panelRef.current?.querySelector<HTMLElement>(FOCUSABLE);
      (target ?? panelRef.current)?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      for (const { element, wasInert, ariaHidden } of isolated) {
        if (!wasInert) element.removeAttribute("inert");
        if (ariaHidden === null) element.removeAttribute("aria-hidden");
        else element.setAttribute("aria-hidden", ariaHidden);
      }
      if (lockScroll) document.body.style.overflow = previousOverflow;
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) delete document.body.dataset.dialogOpen;
      trigger?.focus?.();
    };
  }, [open, initialFocusRef, panelRef, lockScroll]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  const trapTab = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (element) => element.getClientRects().length > 0
    );
    if (focusable.length === 0) {
      event.preventDefault();
      panel.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    const index = active instanceof HTMLElement ? focusable.indexOf(active) : -1;
    if (index === -1) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && index === 0) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && index === focusable.length - 1) {
      event.preventDefault();
      first.focus();
    }
  };
  return { trapTab };
}
