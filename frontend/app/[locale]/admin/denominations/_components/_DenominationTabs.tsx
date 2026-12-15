"use client";

import { Link } from "../../../../../i18n/navigation";
import { cx } from "../../../_components/_cx";

const TAB = "shrink-0 whitespace-nowrap border-b-2 px-2.5 py-3 text-control font-medium transition-colors sm:px-4 sm:py-3.5";

export type DenominationTab = "record" | "matrix";

/**
 * The two views of one denomination.
 *
 * Real links, not a client-side toggle: the matrix view is a filtered page with
 * its own query string, and an author who reloads or shares ?tab=matrix should
 * land on the same view. Each entry navigates to a different page, so there is
 * no tablist or tabpanel here: these are links in a nav landmark, with
 * `aria-current` marking the view that is open.
 */
export function DenominationTabs({ id, tab }: { id: string; tab: DenominationTab }) {
  const tabs = [
    { id: "record" as const, label: "Record", href: "/admin/denominations/" + id },
    { id: "matrix" as const, label: "Matrix", href: "/admin/denominations/" + id + "?tab=matrix" },
  ];
  return (
    <nav aria-label="Denomination views" className="mt-6 border-b border-rule">
      <div
        className="flex snap-x items-stretch gap-0 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:thin] [&::-webkit-scrollbar]:h-1 [&::-webkit-scrollbar-thumb]:bg-rule-strong [&::-webkit-scrollbar-track]:bg-transparent"
      >
        {tabs.map((entry) => {
          const active = entry.id === tab;
          return (
            <Link
              key={entry.id}
              href={entry.href}
              aria-current={active ? "page" : undefined}
              className={cx(
                TAB,
                active
                  ? "border-accent text-accent-deep"
                  : "border-transparent text-ink-muted hover:border-rule-strong hover:text-ink",
              )}
            >
              {entry.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
