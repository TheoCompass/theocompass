"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/**
 * The mobile filter panel is a 500px wall if it starts open. Keep the desktop
 * panel in the page flow, but let a phone start with the two controls it needs
 * and reveal the rest on demand.
 */
export function FilterDisclosure({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="well p-3 md:p-4">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex min-h-10 w-full items-center justify-between gap-3 text-left md:hidden"
      >
        <span className="meta">Filters{active ? " · active" : ""}</span>
        <ChevronDown
          aria-hidden
          className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${open ? "rotate-180" : ""}`}
          strokeWidth={1.75}
        />
      </button>
      <div className={open ? "mt-3 md:mt-0" : "mt-3 hidden md:block"}>{children}</div>
    </div>
  );
}
