"use client";

/**
 * Expand or collapse every stance band at once.
 *
 * The groups are native <details> elements, so they work without JavaScript.
 * This is only the shortcut a 125-question record needs: open everything to
 * scan, or close everything to see the shape of the page again.
 */
export function ExpandAll() {
  const setAll = (open: boolean) => {
    document
      .querySelectorAll<HTMLDetailsElement>("details[data-stance-group]")
      .forEach((element) => {
        element.open = open;
      });
  };

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => setAll(true)}
        className="inline-flex min-h-8 items-center rounded-card px-2 text-control text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
      >
        Expand all
      </button>
      <button
        type="button"
        onClick={() => setAll(false)}
        className="inline-flex min-h-8 items-center rounded-card px-2 text-control text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
      >
        Collapse all
      </button>
    </div>
  );
}
