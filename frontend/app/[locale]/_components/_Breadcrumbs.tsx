import { Link } from "../../../i18n/navigation";
import { ChevronRight } from "lucide-react";

/**
 * The trail back up from a record.
 *
 * A record opened from a filtered list has to be able to return to that list,
 * not to a generic index. The last crumb is the page itself and carries no
 * link; every earlier crumb is a real destination.
 */

export interface Crumb {
  href?: string;
  label: string;
}

export function Breadcrumbs({ items, className }: { items: Crumb[]; className?: string }) {
  if (items.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="flex min-w-0 flex-wrap items-center gap-1.5 text-control text-ink-soft">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="flex min-w-0 items-center gap-1.5">
              {index > 0 && (
                <ChevronRight
                  aria-hidden
                  className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                  strokeWidth={1.75}
                />
              )}
              {item.href !== undefined && !last ? (
                <Link href={item.href} className="inline-flex min-h-[44px] items-center transition-colors hover:text-ink">
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={last ? "page" : undefined}
                  className={last ? "min-w-0 truncate text-ink" : undefined}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
