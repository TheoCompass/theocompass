"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import { buttonClasses } from "../_components/_Button";

/**
 * The directory's one filter surface.
 *
 * A plain GET form first: every control is a URL parameter, so the result is
 * shareable, reloadable and works with JavaScript switched off. The change
 * handler only adds convenience on top (picking a family or sort re-submits
 * the same form on Enter or change).
 */
export function DirectoryFilters({
  action,
  query,
  family,
  families,
  status,
  sort,
  sortLabels,
  fromResults,
  phone,
}: {
  action: string;
  query: string;
  family: string;
  families: string[];
  status: "all" | "active" | "historic";
  sort: "name" | "name-desc" | "oldest" | "newest";
  sortLabels: Record<string, string>;
  fromResults: boolean;
  /** Preserve the phone-sized page (18 cards) across a filter submission. */
  phone: boolean;
}) {
  const activeCount =
    (query !== "" ? 1 : 0) + (family !== "" ? 1 : 0) + (status !== "all" ? 1 : 0) + (sort !== "name" ? 1 : 0);
  const [open, setOpen] = useState(true);

  // The phone starts with the filters folded away so the first result is close
  // to the top. Active filters keep the sheet open; from md up the controls are
  // always visible, with the summary hidden.
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 48rem)");
    const sync = () => {
      if (desktop.matches) setOpen(true);
      else if (activeCount === 0) setOpen(false);
    };
    sync();
    desktop.addEventListener("change", sync);
    return () => desktop.removeEventListener("change", sync);
  }, [activeCount]);

  const submitOnChange = (event: FormEvent<HTMLSelectElement>) => {
    event.currentTarget.form?.requestSubmit();
  };

  return (
    <details className="group" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="meta flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 md:hidden">
        <span>Filters{activeCount > 0 ? ` (${activeCount})` : ""}</span>
        <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180" strokeWidth={1.75} />
      </summary>
    <form method="get" action={action} className="mt-3 md:mt-0">
      {fromResults && <input type="hidden" name="from" value="results" />}
      {phone && <input type="hidden" name="phone" value="1" />}
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
        <label className="min-w-0 flex-1 md:basis-64">
          <span className="meta block">Search traditions</span>
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="Name contains…"
            className="field mt-1.5 w-full bg-paper px-3 py-2 text-body text-ink placeholder:text-ink-muted"
          />
        </label>

        <label className="min-w-0 md:flex-1 md:basis-48 lg:max-w-64">
          <span className="meta block">Family</span>
          <select
            name="family"
            defaultValue={family}
            onChange={submitOnChange}
            className="field mt-1.5 w-full bg-paper px-2.5 py-2 text-control text-ink"
          >
            <option value="">All families</option>
            {families.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>

        <label className="min-w-0 md:flex-1 md:basis-40 lg:max-w-44">
          <span className="meta block">Status</span>
          <select
            name="status"
            defaultValue={status}
            onChange={submitOnChange}
            className="field mt-1.5 w-full bg-paper px-2.5 py-2 text-control text-ink"
          >
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="historic">Historic</option>
          </select>
        </label>

        <label className="min-w-0 md:flex-1 md:basis-44 lg:max-w-48">
          <span className="meta block">Sort</span>
          <select
            name="sort"
            defaultValue={sort}
            onChange={submitOnChange}
            className="field mt-1.5 w-full bg-paper px-2.5 py-2 text-control text-ink"
          >
            {Object.entries(sortLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <button type="submit" className={buttonClasses({ variant: "primary", size: "md", className: "w-full md:w-auto" })}>
          Apply filters
        </button>
      </div>
    </form>
    </details>
  );
}
