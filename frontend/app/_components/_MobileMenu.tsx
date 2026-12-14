"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import { COMMUNITY, SITE_NAV } from "../../lib/site";
import { IconButton } from "./_Button";
import { cx } from "./_cx";
import { QuizEntryButton } from "./_QuizEntryButton";
import { useModalA11y } from "./_useModalA11y";

/**
 * The phone drawer.
 *
 * It was inside the landing page, which is why `/roadmap` and `/changelog` had
 * no way to reach the quiz at all, and why the landing page had to stay a client
 * component for one boolean. It is now the only part of the masthead that needs
 * state, so the pages that render the masthead can stay on the server.
 *
 * It is a modal, and now behaves like one: `role="dialog"`, `aria-modal`, focus
 * moves into the sheet and returns to the hamburger, Tab stays inside it, and
 * Escape closes - all from `useModalA11y`, the same hook `_Dialog` uses. It used
 * to close on Escape and nothing else, so a keyboard user tabbed straight past
 * the four links into the page behind the scrim, and a screen reader never
 * heard that the menu was a boundary at all.
 *
 * A resize to desktop closes it, from this component rather than the hook: an
 * open drawer that survives a resize is an invisible open state, and the next
 * tap on the hamburger then reads as "already open".
 */
export function MobileMenu({ current }: { current?: string }) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 48rem)");
    const onBreakpoint = () => {
      if (desktop.matches) setOpen(false);
    };
    desktop.addEventListener("change", onBreakpoint);
    return () => desktop.removeEventListener("change", onBreakpoint);
  }, []);

  const { trapTab } = useModalA11y({ open, onClose: close, panelRef });

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((wasOpen) => !wasOpen)}
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? "Close menu" : "Open menu"}
        /* `-mr-2` cancels the 8px inset so the icon's right edge lands on the
           column's content edge, like the wordmark's left edge does; the hit
           area still reaches into the gutter. */
        className="-mr-2 rounded-card p-2 text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
      >
        <Menu aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
      </button>

      {open && (
        <>
          {/* The drawer used to float over a page that kept scrolling behind it,
              with nothing saying where it ended. A scrim closes it and marks the
              boundary; `top-full` starts it under the header, which is why it
              stays anchored here even though a `backdrop-filter` parent would
              otherwise scope any `fixed` descendant to the header's box. */}
          <div
            aria-hidden="true"
            onClick={close}
            className="animate-fade-in absolute left-0 top-full h-[100dvh] w-full cursor-default bg-ink/25"
          />

          <div
            id="mobile-menu"
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Site menu"
            tabIndex={-1}
            onKeyDown={trapTab}
            className="animate-fade-in absolute inset-x-0 top-full z-10 border-b border-rule bg-paper-raised shadow-float outline-none"
          >
            <div className="flex items-center justify-between border-b border-rule px-5 py-1.5">
              <span className="meta">Menu</span>
              <IconButton label="Close menu" icon={X} size="sm" onClick={close} />
            </div>

            <nav aria-label="Site" className="px-5 text-control font-medium text-ink-soft">
              {SITE_NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={close}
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
                onClick={close}
                className="block border-b border-rule py-3 transition-colors hover:text-ink"
              >
                {COMMUNITY.label}
              </a>
              <div className="py-3">
                <QuizEntryButton
                  icon={ArrowRight}
                  iconPosition="end"
                  onClick={close}
                  className="w-full"
                >
                  Start the quiz
                </QuizEntryButton>
              </div>
            </nav>
          </div>
        </>
      )}
    </div>
  );
}
