"use client";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, Search } from "lucide-react";
import { foldName } from "../_helpers";
export type DenominationChoice = { id: string; name: string };
export function DenominationPicker({
  label,
  placeholder,
  clearLabel,
  options,
  selected,
  onSelect,
  loading = false,
}: {
  label: string;
  placeholder: string;
  clearLabel: string;
  options: DenominationChoice[];
  selected: DenominationChoice | null;
  onSelect: (next: DenominationChoice | null) => void;
  loading?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [activeTouched, setActiveTouched] = useState(false);
  const fieldRef = useRef<HTMLInputElement | null>(null);
  const fieldId = useId();
  const labelId = useId();
  const listId = useId();
  const statusId = useId();
  const matches = useMemo<DenominationChoice[]>(() => {
    const needle = foldName(query.trim());
    if (needle === "") return options;
    const starting: DenominationChoice[] = [];
    const holding: DenominationChoice[] = [];
    options.forEach((option) => {
      const name = foldName(option.name);
      if (name.startsWith(needle)) starting.push(option);
      else if (name.includes(needle)) holding.push(option);
    });
    return [...starting, ...holding];
  }, [options, query]);
  const listOpen = open && matches.length > 0;
  const activeIndex =
    listOpen && (activeTouched || query.trim() !== "")
      ? Math.min(Math.max(active, 0), matches.length - 1)
      : -1;
  useEffect(() => {
    if (activeIndex < 0) return;
    document.getElementById(`${listId}-o${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, listId]);
  function close(): void {
    setOpen(false);
    setActive(-1);
    setActiveTouched(false);
  }
  function commit(choice: DenominationChoice): void {
    onSelect(choice);
    setQuery("");
    close();
  }
  function clear(): void {
    onSelect(null);
    setQuery("");
    close();
    fieldRef.current?.focus();
  }
  function changeQuery(value: string): void {
    setQuery(value);
    setOpen(true);
    setActive(value.trim() === "" ? -1 : 0);
    setActiveTouched(false);
  }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (matches.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setOpen(true);
      setActiveTouched(true);
      setActive((current) => {
        const next = current < 0 ? (step === 1 ? 0 : matches.length - 1) : current + step;
        return Math.min(Math.max(next, 0), matches.length - 1);
      });
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      if (matches.length === 0) return;
      setOpen(true);
      setActiveTouched(true);
      setActive(event.key === "Home" ? 0 : matches.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (!listOpen) {
        setOpen(true);
        return;
      }
      const choice = matches[activeIndex];
      if (choice) commit(choice);
    } else if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        close();
      } else if (query !== "") {
        event.preventDefault();
        setQuery("");
      }
    }
  }
  const status = (() => {
    if (loading) return "Loading traditions…";
    if (options.length === 0) return "No traditions to compare against.";
    const needle = query.trim();
    if (needle === "") return `${options.length} traditions.`;
    if (matches.length === 0) return `No tradition matches “${needle}”.`;
    return `${matches.length} of ${options.length} traditions match “${needle}”.`;
  })();
  return (
    <div className="w-full">
      <label htmlFor={fieldId} id={labelId} className="meta block">
        {label}
      </label>

      <div className="relative">
        <div className="well mt-1 overflow-hidden focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-cerulean-600">
          <div
            className="flex min-h-[44px] items-center gap-1.5 px-2.5"
            onMouseDown={(event) => {
              if (event.target === fieldRef.current) return;
              event.preventDefault();
              fieldRef.current?.focus();
              setOpen(true);
            }}
          >
            <Search
              aria-hidden="true"
              strokeWidth={2}
              className="h-3.5 w-3.5 shrink-0 text-ink-muted"
            />
            <input
              id={fieldId}
              ref={fieldRef}
              type="text"
              role="combobox"
              aria-expanded={listOpen}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={activeIndex < 0 ? undefined : `${listId}-o${activeIndex}`}
              aria-describedby={statusId}
              value={query}
              onChange={(event) => changeQuery(event.target.value)}
              onKeyDown={onKeyDown}
              onFocus={() => setOpen(true)}
              onClick={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              disabled={loading || options.length === 0}
              autoComplete="off"
              spellCheck={false}
              placeholder={placeholder}
              className="w-full self-stretch bg-transparent py-1.5 text-control text-ink placeholder:text-ink-muted focus-visible:outline-none disabled:cursor-not-allowed"
            />
          </div>

          {/* The answer, inside the same plate: the field finds, this line says
              what was found, and Clear puts the rails back to one marker. */}
          {selected !== null && (
            <div className="flex items-center gap-2 border-t border-rule bg-cerulean-50 px-2.5 py-1.5">
              <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-cerulean-800" />
              <span className="min-w-0 flex-1 truncate text-meta font-semibold text-ink-soft">
                {selected.name}
              </span>
              <button
                type="button"
                onClick={clear}
                aria-label={clearLabel}
                className="inline-flex min-h-[44px] shrink-0 items-center text-meta font-semibold text-ink-muted underline decoration-rule-strong underline-offset-2 hover:text-ink"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {/* The list hangs under the plate rather than growing inside it: the
            axes below must not move when the field takes focus. */}
        {listOpen && (
          <div
            id={listId}
            role="listbox"
            aria-labelledby={labelId}
            className="card shadow-plate absolute top-full right-0 left-0 z-10 mt-1 max-h-64 overflow-y-auto"
          >
            {matches.map((option, index) => {
              const isActive = index === activeIndex;
              const isSelected = selected !== null && selected.id === option.id;
              return (
                <div
                  key={option.id}
                  id={`${listId}-o${index}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => commit(option)}
                  onMouseEnter={() => {
                    setActive(index);
                    setActiveTouched(true);
                  }}
                  className={`flex min-h-[44px] cursor-pointer items-center gap-2 px-2.5 py-1.5 text-control ${
                    isActive ? "bg-cerulean-100 text-cerulean-900" : "text-ink-soft"
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate" title={option.name}>
                    {option.name}
                  </span>
                  {isSelected && (
                    <Check aria-hidden="true" className="h-3 w-3 shrink-0 text-cerulean-800" />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <p id={statusId} role="status" className="mt-1 text-meta text-ink-muted">
        {status}
      </p>
    </div>
  );
}
