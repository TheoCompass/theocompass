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
 * `quiet` fades the card to `opacity-80` whenever another no-answer control owns
 * the question: its sibling, or "None of the above". It is a fade, not a grey —
 * the red door stays red, the plate stays a plate, and only presence drops, so a
 * faded card never reads as disabled. Hover or keyboard focus restores it, because
 * pressing it is how the reader changes their mind.
 *
 * 80% is the measured floor: at it, `punch-ink` holds 4.75:1 and `ink-soft`
 * 4.65:1 on the faded plate; at 70% they fall to 3.95 and 3.68, under AA.
 *
 * Hovering one changes only that card: it rises 1px, the same lift a chip in the
 * cloud makes. It deliberately does *not* recede the answer list. An earlier
 * version previewed the fade on hover — the pointer reaching a door dropped the
 * rows above it to 40% — and that dimmed the very list the reader was still
 * reading, on the way to a control they had not pressed. The fade is the
 * consequence of a choice, not an announcement of one, so it happens on the
 * click and nowhere else.
 *
 * Choosing one is acknowledged by the settle "None of the above" also gets: a
 * one-shot dim, because no position was recorded. It lives in `globals.css`, is
 * removed by the global reduced-motion guard, and carries nothing on its own —
 * the border and the tick state the answer.
 */
export type SilenceTone = "apathetic" | "hostile";

/**
 * One copy deck for both surfaces. The tutorial teaches the buttons the reader
 * is about to see, so it must never paraphrase them. Only the title and the one
 * line under it: what a silence does to the score is explained in the help
 * dialog, not printed under the card the reader just pressed.
 */
export const SILENCE_COPY: Record<
  SilenceTone,
  { title: string; description: string }
> = {
  apathetic: {
    title: "This question doesn’t apply to me",
    description: "The question is outside your beliefs.",
  },
  hostile: {
    title: "I reject the question",
    description: "The premise is wrong, not just the options.",
  },
};

export interface SilenceCardProps {
  title: string;
  description: string;
  selected: boolean;
  tone: SilenceTone;
  /** Faded while another no-answer control owns the question; still pressable. */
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
        "flex w-full items-start gap-4 rounded-card border p-4 text-left transition hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        selected && "animate-quiet-settle",
        selected
          ? hostile
            ? "border-punch-700 bg-punch-soft"
            : "border-accent bg-accent-soft"
          : cx(
              hostile
                ? "border-punch-300 bg-paper-raised hover:border-punch-700 hover:bg-punch-soft/60"
                : "border-rule bg-paper-raised hover:border-rule-strong",
              quieted && "opacity-80 hover:opacity-100 focus-visible:opacity-100",
            ),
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
            hostile ? "text-punch-ink" : "text-ink",
          )}
        >
          {title}
        </span>
        <span className="mt-1 block text-body leading-snug text-ink-soft">
          {description}
        </span>
      </span>
    </button>
  );
}
