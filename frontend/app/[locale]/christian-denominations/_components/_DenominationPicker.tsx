"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, Search } from "lucide-react";
import { foldName } from "../_helpers";

/** One tradition as the picker offers it: the id the answer remembers and the
 *  name it prints. */
export type DenominationChoice = { id: string; name: string };

/**
 * The comparison picker: find a tradition by typing its name.
 *
 * It replaced a native `<select>` of 230 rows. A select cannot be typed into on
 * most platforms, its type-ahead only jumps by whole prefix and says nothing
 * about what it matched, and it cannot report which row is highlighted -- so
 * finding "Evangelical Covenant" meant scrolling a list the reader could not
 * search, in a panel where that name is what every comparison row prints.
 *
 * The ARIA contract is the one `PickerBox` in `_PostQuizFeedback.tsx` follows,
 * because `frontend` has no headless UI dependency and this is the second
 * hand-written combobox in the app: `role="combobox"` with `aria-expanded`,
 * `aria-controls`, `aria-activedescendant` and `aria-autocomplete="list"` over a
 * `role="listbox"` of `role="option"` rows; up/down walk the list, Home/End jump
 * to its ends, Escape closes it, and Enter takes the highlighted row. Nothing is
 * highlighted until the reader types or arrows, so an Enter on an untouched
 * field opens the list rather than picking whoever happens to be first. The
 * folding rule is shared (`foldName` in `_helpers.ts`), so the two boxes cannot
 * disagree about whether "baptist" finds "Baptist".
 *
 * Two things are deliberately not what the feedback card's picker does:
 *
 * 1. The list **overlays** the panel instead of growing inside the plate. That
 *    picker's list is the last thing in its card, so opening it pushes a button
 *    and nothing else; here everything below the field is the fourteen axes and
 *    their summary card, and a list that pushed them down would move the page
 *    under the reader on every focus. It stays in local stacking (`z-10`), so a
 *    sticky header still paints over it.
 * 2. The list is **alphabetical, with prefix matches lifted to the top**, where
 *    that picker prints the quiz's ranking. A comparison target is looked up by
 *    name rather than by its place in a result, so relevance has to come from
 *    the query: typing "bap" puts the Baptist rows above "American Baptist..."
 *    without hiding either.
 *
 * The field only narrows what is *offered*, and `selected` is passed in whole
 * rather than looked up in `options` -- a pick that "active only" filters out of
 * the list still prints its name here and still draws its diamond on the rails,
 * because the comparison is a projection of coordinates that exist either way.
 * Clear is the way back to comparing nothing, which is why no row in the list
 * means "none": one list, one way in, one way out.
 *
 * The answer prints inside the plate because the field itself has to stay empty
 * to be typed into -- a field holding the pick cannot be searched from -- and the
 * line underneath reports the pool and the match count, which is also where "no
 * tradition matches" is said. When nothing matches, the list is not rendered at
 * all, so `aria-expanded` stays truthful instead of opening an empty box.
 */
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
  /** What the Clear button is called to a screen reader ("Clear comparison"). */
  clearLabel: string;
  /** The rows on offer, in the order they are listed when nothing is typed. */
  options: DenominationChoice[];
  /** The answer, or `null` when nothing is compared. */
  selected: DenominationChoice | null;
  onSelect: (next: DenominationChoice | null) => void;
  /** True while the bundle is still arriving: the field waits rather than lies. */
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

  /**
   * What the query matches: names starting with it first, then names holding it
   * anywhere. Both keep the alphabetical order they arrived in, so the first
   * result of "bap" is the first Baptist row, not whichever happened to sort
   * there.
   */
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

  /** Nothing to list is not an open list: a query that matches no row says so
   *  underneath instead of showing an empty box. */
  const listOpen = open && matches.length > 0;

  /** The highlight, and the row Enter takes. Empty until the reader arrows into
   *  the list or types, so a stray Enter cannot compare against the first row. */
  const activeIndex =
    listOpen && (activeTouched || query.trim() !== "")
      ? Math.min(Math.max(active, 0), matches.length - 1)
      : -1;

  /** Follow the highlight: arrowing past the fold would otherwise leave it off-screen. */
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
      // There is no form here to submit, but the keys stay the same in both
      // boxes: an Enter that finds the list closed opens it.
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

  /** What the line under the box says: the pool, the match count, or the miss. */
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
            // The icon and the padding read as part of the field, so a press
            // there should put the caret in it -- but a press that already
            // landed on the field is left alone, or it would stop the reader
            // placing the caret by hand. Either way the press asks for the list.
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
              // A press inside the empty field asks for the list too: after a
              // pick the field is empty and still focused, so no focus event
              // arrives and the reader would have to type to see the list.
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
                  // A `mousedown` would blur the field, and blur closes the
                  // list: the pick would land on a list that had already gone.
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
