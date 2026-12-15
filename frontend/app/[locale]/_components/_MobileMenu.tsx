"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, Menu, X } from "lucide-react";
import { COMMUNITY, SITE_NAV } from "../../../lib/site";
import { Link } from "../../../i18n/navigation";

/** Which catalog key names each destination in `SITE_NAV`. */
const NAV_KEYS: Record<(typeof SITE_NAV)[number]["href"], "nav_quiz" | "nav_denominations" | "nav_roadmap" | "nav_changelog"> = {
  "/christian-denominations": "nav_quiz",
  "/denominations": "nav_denominations",
  "/roadmap": "nav_roadmap",
  "/changelog": "nav_changelog",
};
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
  const t = useTranslations("site_chrome");
  const a11y = useTranslations("a11y");
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    const onBreakpoint = () => {
      if (desktop.matches) setOpen(false);
    };
    desktop.addEventListener("change", onBreakpoint);
    return () => desktop.removeEventListener("change", onBreakpoint);
  }, []);

  const { trapTab } = useModalA11y({ open, onClose: close, panelRef });

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((wasOpen) => !wasOpen)}
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? a11y("close_menu") : a11y("open_menu")}
        /* 44px hit area: centring the 20px icon in it leaves a 12px inset, so
           `-mr-3` puts the icon's right edge back on the column's content edge,
           like the wordmark's left edge does; the hit area still reaches into
           the gutter (the column has 20px of padding). */
        className="-mr-3 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-card p-2 text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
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
            aria-label={a11y("site_menu")}
            tabIndex={-1}
            onKeyDown={trapTab}
            className="animate-fade-in absolute inset-x-0 top-full z-10 border-b border-rule bg-paper-raised shadow-float outline-none"
          >
            <div className="flex items-center justify-between border-b border-rule px-5 py-1.5">
              <span className="meta">{t("menu")}</span>
              <IconButton label={a11y("close_menu")} icon={X} size="sm" onClick={close} />
            </div>

            <nav aria-label={a11y("site")} className="px-5 text-control font-medium text-ink-soft">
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
                  {t(NAV_KEYS[item.href])}
                </Link>
              ))}
              <a
                href={COMMUNITY.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={close}
                className="block border-b border-rule py-3 transition-colors hover:text-ink"
              >
                {t("community")}
              </a>
              <div className="py-3">
                <QuizEntryButton
                  icon={ArrowRight}
                  iconPosition="end"
                  onClick={close}
                  className="w-full"
                >
                  {t("start_the_quiz")}
                </QuizEntryButton>
              </div>
            </nav>
          </div>
        </>
      )}
    </div>
  );
}
