"use client";

import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";

/**
 * One sortable column head.
 *
 * Sorting belongs to the table, not to a select above it: a reader who wants to
 * order by validation clicks the word "Validation". The state lives in the URL
 * (`sort` and `dir`) so opening a record and coming back keeps the order, and
 * `aria-sort` tells a screen reader which column is doing the work.
 */

export type SortDir = "asc" | "desc";

export function SortHeader({
  label,
  column,
  sort,
  dir,
  onSort,
  align = "left",
  className,
}: {
  label: string;
  column: string;
  sort: string;
  dir: SortDir;
  onSort: (column: string) => void;
  align?: "left" | "right";
  className?: string;
}) {
  const active = sort === column;
  const ariaSort = active ? (dir === "asc" ? "ascending" : "descending") : "none";
  const Icon = active ? (dir === "asc" ? ArrowUp : ArrowDown) : ChevronsUpDown;

  return (
    <th
      scope="col"
      aria-sort={ariaSort}
      className={`border-b border-rule px-3 py-2 font-medium ${align === "right" ? "text-right" : "text-left"} ${className ?? ""}`}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className={`inline-flex items-center gap-1 text-meta transition-colors hover:text-ink ${
          active ? "text-ink" : "text-ink-muted"
        } ${align === "right" ? "flex-row-reverse" : ""}`}
      >
        {label}
        <Icon aria-hidden className="h-3 w-3 shrink-0" strokeWidth={1.75} />
      </button>
    </th>
  );
}
