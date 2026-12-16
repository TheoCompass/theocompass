"use client";

import { Link } from "../../../../i18n/navigation";
import { usePathname } from "../../../../i18n/navigation";
import { Plus } from "lucide-react";

/**
 * The moderator section rail.
 *
 * Admin used to be a hub with four doors and no corridor: every page carried a
 * "Back" button, and the only way to reach a sibling was to go back to the
 * overview first. These five links are the corridor. The current section keeps
 * its tint and its weight, so a moderator always knows which half of the desk
 * they are standing in.
 */

const SECTIONS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/questions", label: "Questions" },
  { href: "/admin/denominations", label: "Denominations" },
  { href: "/admin/denominations/matrix", label: "Matrix" },
  { href: "/mod/feedback", label: "Feedback" },
  { href: "/mod/founding-members", label: "Founding members" },
] as const;

function isActive(href: string, pathname: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  if (href === "/admin/denominations/matrix") {
    return pathname === href || pathname.startsWith(`${href}/`);
  }
  if (href === "/admin/denominations") {
    return pathname.startsWith(href) && !pathname.startsWith("/admin/denominations/matrix");
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminNav() {
  const pathname = usePathname() ?? "/admin";

  return (
    <nav aria-label="Moderator sections" className="flex flex-wrap items-center gap-1 py-1.5">
      {SECTIONS.map((section) => {
        const active = isActive(section.href, pathname);
        return (
          <Link
            key={section.href}
            href={section.href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex min-h-[44px] shrink-0 items-center rounded-card px-2.5 py-1.5 text-control transition-colors ${
              active
                ? "bg-muted-soft font-medium text-ink"
                : "text-ink-soft hover:bg-muted-soft hover:text-ink"
            }`}
          >
            {section.label}
          </Link>
        );
      })}

      {pathname !== "/admin/questions/new" && (
        <Link
          href="/admin/questions/new"
          className="ml-auto inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-card bg-accent px-2.5 py-1.5 text-control font-medium text-white shadow-plate transition-colors hover:bg-accent-deep"
        >
          <Plus aria-hidden className="h-3.5 w-3.5" strokeWidth={2} />
          New question
        </Link>
      )}
    </nav>
  );
}
