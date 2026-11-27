"use client";

import { Check, Info } from "lucide-react";
import { useId } from "react";
import { cx } from "../../_components/_Button";

/**
 * A selectable answer card.
 *
 * The whole card is the hit target; the only other control is the context
 * disclosure, a quiet inline text button at the top-right so it reads as
 * reference rather than a second action. Opening it never changes the answer.
 * There is one border: selected is `border-accent` + `bg-accent-soft`, with no
 * ring, keyline or dimming to compete with it.
 *
 * `receded` is the fallback state's visual downgrade, not a disabled state:
 * the list stays readable and clickable, but its cards flatten so the chosen
 * fallback can sit in front.
 *
 * Group semantics belong to the parent:
 *   - single: wrap the list in `role="radiogroup"` and pass a roving `tabIndex`
 *     plus arrow-key handling.
 *   - multi: wrap the list in `role="group"`; each card is a `checkbox` and
 *     arrow keys are left to the browser.
 */
export interface ChoiceCardProps {
  title: string;
  selected: boolean;
  onSelect: () => void;
  mode?: "single" | "multi";
  disabled?: boolean;
  /** Inline context shown by the disclosure button. Omit for a plain card. */
  info?: string | null;
  infoOpen?: boolean;
  onToggleInfo?: () => void;
  /** Roving tab stop, or `-1` for the non-active radios in a group. */
  tabIndex?: number;
  /** Visually set back while a fallback is the active answer; still selectable. */
  receded?: boolean;
  className?: string;
}

export function ChoiceCard({
  title,
  selected,
  onSelect,
  mode = "single",
  disabled = false,
  info,
  infoOpen = false,
  onToggleInfo,
  tabIndex,
  receded = false,
  className,
}: ChoiceCardProps) {
  const infoId = useId();
  // The receded list is deliberately quiet: no Context controls competing with
  // the fallback that is now in front. Selecting a row restores the full card.
  const hasInfo = Boolean(info && onToggleInfo && !receded);

  return (
    <div
      className={cx(
        "rounded-md border transition-colors",
        selected
          ? "border-accent bg-accent-soft"
          : receded
            ? cx(
                "border-rule/70 bg-paper/60",
                !disabled && "hover:border-rule-strong hover:bg-paper-raised",
              )
            : cx(
                "bg-paper-raised border-rule",
                !disabled && "hover:border-rule-strong",
              ),
        className,
      )}
    >
      <div className="flex items-start">
        <button
          type="button"
          role={mode === "multi" ? "checkbox" : "radio"}
          aria-checked={selected}
          disabled={disabled}
          tabIndex={tabIndex}
          onClick={onSelect}
          className="flex min-h-14 min-w-0 flex-1 items-start gap-4 rounded-md p-4 text-left disabled:cursor-not-allowed disabled:text-ink-muted"
        >
          <span
            aria-hidden="true"
            className={cx(
              "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border transition-colors",
              mode === "multi" ? "rounded-sm" : "rounded-full",
              selected
                ? "border-accent bg-accent text-white"
                : receded
                  ? "border-rule-strong bg-paper text-ink-muted"
                  : "border-rule-strong bg-paper-raised",
            )}
          >
            {selected && (
              <Check className="h-3.5 w-3.5 animate-tick-pop" strokeWidth={2.5} />
            )}
          </span>
          <span
            className={cx(
              "min-w-0 text-body leading-snug",
              receded && !selected && "text-ink-soft",
            )}
          >
            {title}
          </span>
        </button>

        {hasInfo && (
          <div className="shrink-0 py-3 pr-3">
            <button
              type="button"
              aria-label={`${infoOpen ? "Hide" : "Show"} context for: ${title}`}
              title={`${infoOpen ? "Hide" : "Show"} context`}
              aria-expanded={infoOpen}
              aria-controls={infoId}
              onClick={onToggleInfo}
              className={cx(
                "flex h-8 items-center gap-1 rounded-sm px-1 text-2xs font-medium underline decoration-rule-strong underline-offset-2 transition-colors",
                infoOpen
                  ? "text-accent-deep decoration-accent"
                  : "text-ink-muted hover:text-accent-deep hover:decoration-accent",
              )}
            >
              <Info aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>{infoOpen ? "Hide" : "Context"}</span>
            </button>
          </div>
        )}
      </div>

      {hasInfo && info && (
        <div
          id={infoId}
          hidden={!infoOpen}
          className="border-t border-rule px-4 py-4 text-body leading-relaxed text-ink-soft"
        >
          {info}
        </div>
      )}
    </div>
  );
}
