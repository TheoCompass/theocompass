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
 * ring, keyline or dimming to compete with it. A silence does not remove these
 * rows: they are set back (`quiet`) and stay the way to return to an answer.
 *
 * Group semantics belong to the parent:
 *   - single: wrap the list in `role="radiogroup"` and pass a roving `tabIndex`
 *     plus arrow-key handling.
 *   - multi: wrap the list in `role="group"`; each card is a `checkbox` and
 *     arrow keys are left to the browser.
 *
 * One row affirms nothing: "None of the above" passes `settle`, so choosing it
 * dims the whole card once (the neutral-silence acknowledgement) on top of the
 * tick that marks the state.
 *
 * `quiet` is the other half of that idea, and it is a fade rather than a grey.
 * While a no-answer control owns the question, every remaining row drops to
 * `opacity-80` and keeps its own hues — white plate, rule, ink — so the list
 * recedes as one thing instead of each row turning into a disabled-looking grey
 * card. Nothing is disabled: pressing one still answers (and clears the silence).
 * Hover or keyboard focus brings a single row back to full strength, which is the
 * affordance saying it is still an answer.
 *
 * 80% is measured, not chosen. The fade dims every line at once, so the floor is
 * the lowest step where the smallest copy in the row still clears AA: `ink` holds
 * 6.74:1, `ink-soft` 4.65:1 and `punch-ink` 4.75:1 at 80%, while 70% drops them
 * to 5.00 / 3.68 / 3.95 — under AA for the descriptions and the red door.
 *
 * The fade is reached by a choice and by nothing else. Pointing at one of the
 * three no-answer controls used to recede this list to 40% as a preview, and that
 * is gone: those doors sit *below* the list, so the pointer arrives at them while
 * the reader may still be reading the rows above it — dimming the thing someone
 * is looking at to advertise something they are only considering is backwards. It
 * also cost a state nobody can see the edges of (is the pointer still on the
 * door? did the page scroll under it?) to preview a consequence the click already
 * delivers, once, at a readable 80%.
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
  /**
   * For a row that affirms nothing ("None of the above"): choosing it settles
   * the card — a one-shot dim from `globals.css` — instead of only marking it.
   * The tick still carries the state; this is the extra beat that says the
   * question was set aside rather than answered.
   */
  settle?: boolean;
  /**
   * Set back while a no-answer control owns the question. Cosmetic only: the
   * row stays enabled, because clicking it is how the reader returns to an
   * answer.
   */
  quiet?: boolean;
  className?: string;
  /** Tutorial samples on phones put Context under the answer text so the text gets the full column. */
  stackInfoOnMobile?: boolean;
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
  settle = false,
  quiet = false,
  className,
  stackInfoOnMobile = false,
}: ChoiceCardProps) {
  const infoId = useId();
  const hasInfo = Boolean(info && onToggleInfo);

  const quieted = quiet && !selected;

  return (
    <div
      className={cx(
        "lift rounded-card border transition motion-reduce:transition-none",
        settle && selected && "animate-quiet-settle",
        selected
          ? "border-accent bg-accent-soft shadow-lift"
          : cx(
              "border-rule bg-paper-raised shadow-plate",
              !disabled && "hover:border-rule-strong",
            ),
        quieted && "opacity-80 hover:opacity-100 focus-within:opacity-100",
        className,
      )}
    >
      <div className={stackInfoOnMobile ? "flex flex-wrap items-start sm:flex-nowrap" : "flex items-start"}>
        <button
          type="button"
          role={mode === "multi" ? "checkbox" : "radio"}
          aria-checked={selected}
          disabled={disabled}
          tabIndex={tabIndex}
          onClick={onSelect}
          className={cx(
            "flex min-h-14 min-w-0 flex-1 items-start gap-4 rounded-card p-4 text-left disabled:cursor-not-allowed disabled:text-ink-muted",
            stackInfoOnMobile && "basis-full sm:basis-0",
          )}
        >
          <span
            aria-hidden="true"
            className={cx(
              "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border transition-colors",
              mode === "multi" ? "rounded-card" : "rounded-full",
              selected
                ? "border-accent bg-accent text-white"
                : "border-rule-strong bg-paper-raised",
            )}
          >
            {selected && (
              <Check className="h-3.5 w-3.5 animate-tick-pop" strokeWidth={2.5} />
            )}
          </span>
          <span className="min-w-0 text-body leading-snug">{title}</span>
        </button>

        {hasInfo && (
          <div
            className={
              stackInfoOnMobile
                ? "w-full shrink-0 pb-2 pl-12 pr-3 sm:w-auto sm:py-3 sm:pl-0"
                : "shrink-0 py-3 pr-3"
            }
          >
            <button
              type="button"
              aria-label={`${infoOpen ? "Hide" : "Show"} context for: ${title}`}
              title={`${infoOpen ? "Hide" : "Show"} context`}
              aria-expanded={infoOpen}
              aria-controls={infoId}
              onClick={onToggleInfo}
              className={cx(
                "flex min-h-[44px] items-center gap-1 rounded-card px-2 text-control font-medium underline decoration-rule-strong underline-offset-2 transition-colors",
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
