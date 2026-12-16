"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "../../../i18n/navigation";

/**
 * Move keyboard focus to the new page's h1 after a client-side navigation, and
 * announce the route politely for screen-reader users. The first render is the
 * initial load and is left alone; without this, pressing Enter on a header link
 * left `document.activeElement` on BODY and the reader had no idea the page had
 * changed.
 */
export function RouteFocus() {
  const pathname = usePathname();
  const first = useRef(true);
  const [message, setMessage] = useState("");

  // The skip link targets #main-content; a main without tabindex=-1 scrolls
  // into view but leaves keyboard focus on the link.
  useEffect(() => {
    const main = document.getElementById("main-content");
    if (main && !main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
  }, [pathname]);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const frame = requestAnimationFrame(() => {
      const main = document.getElementById("main-content");
      const heading = main?.querySelector("h1") ?? document.querySelector("h1");
      if (heading instanceof HTMLElement) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      } else if (main) {
        main.setAttribute("tabindex", "-1");
        main.focus({ preventScroll: true });
      }
      window.scrollTo({ top: 0, left: 0 });
      setMessage(`Navigated to ${document.title}`);
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  return (
    <p className="sr-only" role="status" aria-live="polite">
      {message}
    </p>
  );
}
