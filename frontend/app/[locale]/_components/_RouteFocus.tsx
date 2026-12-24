"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "../../../i18n/navigation";
export function RouteFocus() {
  const pathname = usePathname();
  const first = useRef(true);
  const [message, setMessage] = useState("");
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
