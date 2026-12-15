"use client";

import { Button } from "../../_components/_Button";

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
      <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
        Expand all
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setAll(false)}>
        Collapse all
      </Button>
    </div>
  );
}
