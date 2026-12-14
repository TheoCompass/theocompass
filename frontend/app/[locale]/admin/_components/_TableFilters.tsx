"use client";

/**
 * The column filter bar shared by the two admin tables.
 *
 * Every filter is a URL query key, so opening a record and coming back lands on
 * exactly the list that was left behind -- the "from" parameter carries the
 * full query string into the editor, and this module is how a list builds and
 * reads those keys. Controls are deliberately generic: the tables know their
 * own columns, this file only knows how a filter looks and behaves.
 */

import type { ReactNode } from "react";
import { X } from "lucide-react";

/** Read one trimmed filter value out of a query string. */
export function readFilter(params: URLSearchParams, key: string): string {
  return (params.get(key) ?? "").trim();
}

/** Return a copy of `params` with one filter set, or removed when empty. */
export function writeFilter(
  params: URLSearchParams,
  key: string,
  value: string,
): URLSearchParams {
  const next = new URLSearchParams(params.toString());
  const trimmed = value.trim();
  if (trimmed === "") next.delete(key);
  else next.set(key, trimmed);
  return next;
}

/** Every table filter sits at the same width and height as the rest of the admin UI. */
const CONTROL =
  "field mt-1 w-full bg-paper px-2.5 py-1.5 text-control text-ink";

export function FilterInput({
  label,
  value,
  onChange,
  placeholder,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  inputMode?: "numeric";
}) {
  const id = `filter-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <div className="min-w-0">
      <label className="meta block" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode={inputMode}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className={CONTROL}
      />
    </div>
  );
}

export function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  const id = `filter-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <div className="min-w-0">
      <label className="meta block" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={CONTROL}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The removable summary of what the table is currently filtered to. */
export function FilterChips({
  chips,
  onRemove,
}: {
  chips: Array<{ key: string; label: string; value: string }>;
  onRemove: (key: string) => void;
}) {
  if (chips.length === 0) return null;

  return (
    <ul className="flex flex-wrap items-center gap-1.5" aria-label="Active filters">
      {chips.map((chip) => (
        <li key={chip.key}>
          <button
            type="button"
            onClick={() => onRemove(chip.key)}
            aria-label={`Remove ${chip.label} filter: ${chip.value}`}
            className="inline-flex items-center gap-1.5 rounded-card border border-rule bg-paper-raised px-2 py-1 text-meta text-ink-soft transition-colors hover:border-rule-strong hover:text-ink"
          >
            <span className="meta">{chip.label}</span>
            <span className="text-ink">{chip.value}</span>
            <X aria-hidden className="h-3 w-3 text-ink-muted" strokeWidth={2} />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label="Filter rows by column"
      className="mt-4 grid gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-4"
    >
      {children}
    </div>
  );
}
