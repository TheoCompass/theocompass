"use client";
import { Check, Minus, X } from "lucide-react";
import { cx } from "../../_components/_Button";
export type SilenceTone = "apathetic" | "hostile";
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
