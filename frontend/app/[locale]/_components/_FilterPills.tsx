import { Link } from "../../../i18n/navigation";
import { cx } from "./_cx";

/**
 * The one segmented filter-pill recipe.
 *
 * The directory's status filters (links: navigation is by URL) and the
 * roadmap's status filters (buttons: the page filters in place) used to be two
 * separate recipes with different sizes and colours. They now share this
 * component: a bordered group with a muted active pill, sentence-case control
 * text and a soft count. Callers still own the data and whether a pill
 * navigates or toggles.
 */
export type FilterPillItem = {
  key: string;
  label: string;
  count: number;
  active: boolean;
  /** Renders a link when present, otherwise a button with `onClick`. */
  href?: string;
  onClick?: () => void;
  /** Optional status dot, coloured by the caller's taxonomy. */
  dotClassName?: string;
};

const PILL_BASE =
  "inline-flex min-h-[44px] items-center gap-1.5 rounded-card px-3 text-control transition-colors";

export function FilterPills({
  ariaLabel,
  items,
  className,
}: {
  ariaLabel: string;
  items: ReadonlyArray<FilterPillItem>;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cx(
        className,
        "inline-flex flex-wrap items-center gap-1 rounded-card border border-rule bg-paper-raised p-1",
      )}
    >
      {items.map((item) => {
        const classes = cx(
          PILL_BASE,
          item.active
            ? "bg-muted-soft font-medium text-ink"
            : "text-ink-soft hover:bg-muted-soft hover:text-ink",
        );
        const content = (
          <>
            {item.dotClassName ? (
              <span
                className={cx("h-1.5 w-1.5 shrink-0 rounded-full", item.dotClassName)}
                aria-hidden="true"
              />
            ) : null}
            {item.label}
            <span className="num text-meta text-ink-muted">{item.count}</span>
          </>
        );
        return item.href !== undefined ? (
          <Link
            key={item.key}
            href={item.href}
            aria-current={item.active ? "true" : undefined}
            className={classes}
          >
            {content}
          </Link>
        ) : (
          <button
            key={item.key}
            type="button"
            aria-pressed={item.active}
            onClick={item.onClick}
            className={classes}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}
