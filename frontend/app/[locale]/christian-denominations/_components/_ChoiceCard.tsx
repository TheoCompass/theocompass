"use client";
import { Check, Info } from "lucide-react";
import { useId } from "react";
import { cx } from "../../_components/_Button";
export interface ChoiceCardProps {
  title: string;
  selected: boolean;
  onSelect: () => void;
  mode?: "single" | "multi";
  disabled?: boolean;
  info?: string | null;
  infoOpen?: boolean;
  onToggleInfo?: () => void;
  tabIndex?: number;
  settle?: boolean;
  quiet?: boolean;
  className?: string;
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
