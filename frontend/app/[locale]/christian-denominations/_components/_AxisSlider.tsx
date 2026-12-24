export function AxisSlider({
  legend,
  labels,
  shortLabels,
  value,
  onChange,
  hint,
  disabled = false,
}: {
  legend: string;
  labels: string[];
  shortLabels: string[];
  value: number;
  onChange: (value: number) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const id = `axis-${legend.replace(/[^a-z]+/gi, "-").toLowerCase()}`;
  const max = labels.length - 1;
  const pct = max > 0 ? (value / max) * 100 : 0;
  const valueLabel = labels[value] ?? labels[0];
  const displayValue = shortLabels[value] ?? valueLabel;
  const firstShort = shortLabels[0] ?? labels[0];
  const lastShort = shortLabels[shortLabels.length - 1] ?? labels[labels.length - 1];
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <label htmlFor={id} className="text-body font-medium text-ink">
          {legend}
        </label>
        <span className="num whitespace-nowrap text-body text-ink-soft">
          {displayValue}
        </span>
      </div>

      <div className="relative mt-4 h-12">
        {/* track: a `.groove`, so the fill reads as riding inside it */}
        <div className="groove pointer-events-none absolute inset-x-2.5 top-1/2 h-1 -translate-y-1/2 rounded-full bg-accent-soft" />
        <div className="pointer-events-none absolute inset-x-2.5 top-1/2 h-1 -translate-y-1/2">
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-150 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="pointer-events-none absolute inset-x-2.5 top-1/2 flex -translate-y-1/2 justify-between">
          {labels.map((_, index) => (
            <span
              key={index}
              className={`h-2.5 w-0.5 rounded-full transition-colors ${
                index <= value ? "bg-paper" : "bg-rule-strong"
              }`}
            />
          ))}
        </div>

        <input
          id={id}
          type="range"
          min={0}
          max={max}
          step={1}
          value={value}
          disabled={disabled}
          aria-valuetext={valueLabel}
          aria-describedby={hintId}
          onChange={(event) => onChange(Number(event.target.value))}
          className="range-thumb absolute inset-0 z-10 h-12 w-full cursor-pointer appearance-none bg-transparent
            [&::-webkit-slider-runnable-track]:h-12 [&::-webkit-slider-runnable-track]:bg-transparent
            [&::-webkit-slider-thumb]:mt-[14px] [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5
            [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full
            [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-paper
            [&::-webkit-slider-thumb]:bg-accent-deep
            [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:hover:scale-110
            [&::-moz-range-track]:h-12 [&::-moz-range-track]:bg-transparent
            [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:rounded-full
            [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-paper
            [&::-moz-range-thumb]:bg-accent-deep"
        />
      </div>

      <div className="mt-2 flex justify-between gap-4">
        <span className="meta">{firstShort}</span>
        <span className="meta text-right">{lastShort}</span>
      </div>

      {hint && (
        <p id={hintId} className="mt-2 text-body leading-snug text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
