"use client";

import { Check, Minus, X } from "lucide-react";
import { cx } from "../../_components/_Button";

/**
 * A fallback answer for a question that does not fit.
 *
 * The two silences are deliberately not the same control with a different
 * label: the apathetic one is neutral, while rejecting the question is a red
 * action with a different scoring consequence. Keeping both in one component
 * means the tutorial and the question screen cannot drift apart.
 *
 * The parent owns the radio group; this card is the `role="radio"` member.
 * `quiet` visually sets back the fallback that was not chosen while its sibling
 * is active; it remains clickable. It affects only these two cards, never the
 * answer list above.
 */
export type SilenceTone = "apathetic" | "hostile";

/**
 * One copy deck for both surfaces. The tutorial teaches the buttons the reader
 * is about to see, so it must never paraphrase them.
 */
export const SILENCE_COPY: Record<
  SilenceTone,
  { title: string; description: string; consequence: string }
> = {
  apathetic: {
    title: "This question doesn’t apply to me",
    description: "The question is outside your beliefs.",
    consequence:
      "No position recorded: you stay neutral on this topic instead of being placed on either side.",
  },
  hostile: {
    title: "I reject the question",
    description: "The premise is wrong, not just the options.",
    consequence:
      "Recorded as rejecting the premise: traditions that affirm this question will match you less closely.",
  },
};

export interface SilenceCardProps {
  title: string;
  description: string;
  selected: boolean;
  tone: SilenceTone;
  /** Set back the unselected sibling while the other card is active. */
  quiet?: boolean;
  onSelect: () => void;
  className?: string;
}

export function SilenceCard({
  title,
  description,
  selected,
  tone,
  quiet = false,
  onSelect,
  className,
}: SilenceCardProps) {
  const hostile = tone === "hostile";
  const quieted = quiet && !selected;
  const Marker = hostile ? X : Minus;

  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cx(
        "flex w-full items-start gap-4 rounded-card border p-4 text-left transition-colors",
        selected
          ? hostile
            ? "border-punch-700 bg-punch-soft"
            : "border-accent bg-accent-soft"
          : quieted
            ? "border-rule bg-paper/60 hover:border-rule-strong hover:bg-paper-raised"
            : hostile
              ? "border-punch-300 bg-paper-raised hover:border-punch-700 hover:bg-punch-soft/60"
              : "border-rule bg-paper-raised hover:border-rule-strong",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
          selected
            ? hostile
              ? "border-punch-700 bg-punch-700 text-white"
              : "border-accent bg-accent text-white"
            : quieted
              ? "border-rule-strong bg-paper text-ink-muted"
              : hostile
                ? "border-punch-300 bg-paper-raised text-punch-ink"
                : "border-rule-strong bg-paper-raised text-ink-muted",
        )}
      >
        {selected ? (
          <Check className="h-3 w-3 animate-tick-pop" strokeWidth={3} />
        ) : (
          <Marker className="h-3 w-3" strokeWidth={2.5} />
        )}
      </span>

      <span className="min-w-0">
        <span
          className={cx(
            "block text-body font-medium leading-snug",
            quieted ? "text-ink-soft" : hostile ? "text-punch-ink" : "text-ink",
          )}
        >
          {title}
        </span>
        <span
          className={cx(
            "mt-1 block text-body leading-snug",
            quieted ? "text-ink-muted" : "text-ink-soft",
          )}
        >
          {description}
        </span>
      </span>
    </button>
  );
}
