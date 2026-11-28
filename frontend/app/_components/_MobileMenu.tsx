"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import { COMMUNITY, SITE_NAV } from "../../lib/site";
import { cx } from "./_cx";

/**
 * The phone drawer.
 *
 * It was inside the landing page, which is why `/roadmap` and `/changelog` had
 * no way to reach the quiz at all, and why the landing page had to stay a client
 * component for one boolean. It is now the only part of the masthead that needs
 * state, so the pages that render the masthead can stay on the server.
 *
 * Escape and a resize to desktop both close it: without the second, the drawer
 * survives a resize as an invisible open state, and the next tap on the
 * hamburger reads as "already open".
 *
 * Commit note: focus trapping, `aria-modal` and the return-to-trigger live in
 * commit 9, where `useModalA11y` is extracted from `_Dialog`.
 */
export function MobileMenu({ current }: { current?: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const desktop = window.matchMedia("(min-width: 48rem)");
    const onBreakpoint = () => {
      if (desktop.matches) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    desktop.addEventListener("change", onBreakpoint);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      desktop.removeEventListener("change", onBreakpoint);
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((wasOpen) => !wasOpen)}
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? "Close menu" : "Open menu"}
        className="p-2 text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
      >
        {open ? (
          <X aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
        ) : (
          <Menu aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
        )}
      </button>

      {open && (
        <>
          {/* The drawer used to float over a page that kept scrolling behind it,
              with nothing saying where it ended. A scrim closes it and marks the
              boundary; `top-full` starts it under the header, which is why it can
              live inside a `backdrop-blur` parent at all. */}
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
            className="animate-fade-in absolute left-0 top-full h-[100dvh] w-full cursor-default bg-ink/25"
          />

          <div
            id="mobile-menu"
            className="animate-fade-in absolute left-0 top-full z-10 w-full border-b border-rule bg-paper-raised"
          >
            <nav aria-label="Site" className="px-5 text-body font-medium text-ink-soft">
              {SITE_NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={current === item.href ? "page" : undefined}
                  className={cx(
                    "block border-b border-rule py-3 transition-colors hover:text-ink",
                    current === item.href && "text-ink",
                  )}
                >
                  {item.label}
                </Link>
              ))}
              <a
                href={COMMUNITY.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className="block border-b border-rule py-3 transition-colors hover:text-ink"
              >
                {COMMUNITY.label}
              </a>
              <div className="py-3">
                <Link
                  href="/christian-denominations"
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-center gap-1.5 bg-accent px-4 py-2.5 text-body font-semibold text-white transition-colors hover:bg-accent-deep"
                >
                  Start the quiz
                  <ArrowRight aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                </Link>
              </div>
            </nav>
          </div>
        </>
      )}
    </div>
  );
}
