"use client";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, Search } from "lucide-react";
import { foldName } from "../../_helpers";
import {
  COVERAGE_ID,
  PICKER_BOX_CLASS,
  type PickerAnswer,
  type PickerOption,
} from "./_feedback-model";
export function FeedbackPicker({
  label,
  hideLabel = false,
  placeholder,
  coverageName,
  options,
  answer,
  onChange,
  status,
  helpId,
}: {
  label: string;
  hideLabel?: boolean;
  placeholder: string;
  coverageName: string;
  options: PickerOption[];
  answer: PickerAnswer | null;
  onChange: (next: PickerAnswer | null) => void;
  status: (shown: number, query: string) => string;
  helpId: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [activeTouched, setActiveTouched] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<HTMLInputElement | null>(null);
  const fieldId = useId();
  const labelId = useId();
  const listId = useId();
  const statusId = useId();
  const choices = useMemo<PickerOption[]>(() => {
    const needle = foldName(query.trim());
    const matches =
      needle === "" ? options : options.filter((option) => foldName(option.name).includes(needle));
    return [...matches, { id: COVERAGE_ID, name: coverageName, pos: 0 }];
  }, [coverageName, options, query]);
  const listOpen = open && options.length > 0;
  const activeIndex =
    listOpen && (activeTouched || query.trim() !== "") && choices.length > 0
      ? Math.min(Math.max(active, 0), choices.length - 1)
      : -1;
  useEffect(() => {
    if (activeIndex < 0) return;
    const item = document.getElementById(`${listId}-o${activeIndex}`);
    item?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, listId]);
  function commit(choice: PickerOption): void {
    onChange(
      choice.pos === 0 ? { kind: "none" } : { kind: "pick", id: choice.id, name: choice.name }
    );
    setQuery("");
    setOpen(false);
    setActive(-1);
    setActiveTouched(false);
  }
  function clear(): void {
    onChange(null);
    setQuery("");
    setOpen(false);
    setActive(-1);
    setActiveTouched(false);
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
      if (options.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setOpen(true);
      setActiveTouched(true);
      setActive((current) => {
        const next = current < 0 ? (step === 1 ? 0 : choices.length - 1) : current + step;
        return Math.min(Math.max(next, 0), choices.length - 1);
      });
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      if (options.length === 0) return;
      setOpen(true);
      setActiveTouched(true);
      setActive(event.key === "Home" ? 0 : choices.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (!listOpen) {
        setOpen(true);
        return;
      }
      const choice = choices[activeIndex];
      if (choice) commit(choice);
    } else if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        setOpen(false);
        setActive(-1);
      } else if (query !== "") {
        event.preventDefault();
        setQuery("");
      }
    }
  }
  return (
    <div>
      <label
        htmlFor={fieldId}
        id={labelId}
        className={`block text-meta font-semibold text-ink-soft${hideLabel ? " sr-only" : ""}`}
      >
        {label}
      </label>
      <div className={PICKER_BOX_CLASS}>
        <div
          className="flex min-h-[44px] items-center gap-1.5 px-2.5"
          onMouseDown={(event) => {
            if (event.target === fieldRef.current) return;
            event.preventDefault();
            fieldRef.current?.focus();
            setOpen(true);
          }}
        >
          <Search aria-hidden="true" strokeWidth={2} className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
          <input
            id={fieldId}
            ref={fieldRef}
            type="text"
            role="combobox"
            aria-expanded={listOpen}
            aria-controls={listOpen ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={activeIndex < 0 ? undefined : `${listId}-o${activeIndex}`}
            aria-describedby={`${helpId} ${statusId}`}
            value={query}
            onChange={(event) => changeQuery(event.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            disabled={options.length === 0}
            autoComplete="off"
            spellCheck={false}
            placeholder={placeholder}
            className="w-full self-stretch bg-transparent py-1.5 text-control text-ink placeholder:text-ink-muted focus-visible:outline-none disabled:cursor-not-allowed"
          />
        </div>

        {answer !== null && (
          <div className="flex items-center gap-2 border-t border-rule bg-cerulean-50 px-2.5 py-1.5">
            <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-cerulean-800" />
            <span className="min-w-0 flex-1 truncate text-meta font-semibold text-ink-soft">
              {answer.kind === "none" ? coverageName : answer.name}
            </span>
            <button
              type="button"
              onClick={clear}
              aria-label={`Clear ${label.toLowerCase()}`}
              className="inline-flex min-h-[44px] shrink-0 items-center text-meta font-semibold text-ink-muted underline decoration-rule-strong underline-offset-2 hover:text-ink"
            >
              Clear
            </button>
          </div>
        )}

        {listOpen && (
          <div
            id={listId}
            ref={listRef}
            role="listbox"
            aria-labelledby={labelId}
            className="max-h-56 overflow-y-auto border-t border-rule"
          >
            {choices.map((option, index) => {
              const isActive = index === activeIndex;
              const selected =
                answer !== null &&
                (option.pos === 0
                  ? answer.kind === "none"
                  : answer.kind === "pick" && answer.id === option.id);
              return (
                <div
                  key={option.id}
                  id={`${listId}-o${index}`}
                  role="option"
                  aria-selected={selected}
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
                  <span className="num w-8 shrink-0 text-right text-meta text-ink-muted">
                    {option.pos === 0 ? "—" : `#${option.pos}`}
                  </span>
                  <span className="min-w-0 flex-1">{option.name}</span>
                  {selected && (
                    <Check aria-hidden="true" className="h-3 w-3 shrink-0 text-cerulean-800" />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <p id={statusId} role="status" className="mt-1 text-meta text-ink-muted">
        {status(choices.length - 1, query)}
      </p>
    </div>
  );
}
