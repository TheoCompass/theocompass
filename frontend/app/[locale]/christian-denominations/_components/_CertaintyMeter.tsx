import { CERTAINTY_MARK, CERTAINTY_SLOTS, SURFACE } from "../../../../lib/palette";
const SIZES = {
  xs: { w: "0.25rem", h: "0.625rem", gap: "0.125rem" },
  sm: { w: "0.3125rem", h: "0.75rem", gap: "0.1875rem" },
} as const;
export type CertaintyMeterSize = keyof typeof SIZES;
export function CertaintyMeter({
  value,
  size = "xs",
  className = "",
}: {
  value: number;
  size?: CertaintyMeterSize;
  className?: string;
}) {
  const filled = Math.max(0, Math.min(CERTAINTY_SLOTS, Math.round(value)));
  const dims = SIZES[size];
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-end ${className}`}
      style={{ gap: dims.gap }}
    >
      {Array.from({ length: CERTAINTY_SLOTS }, (_, i) => (
        <span
          key={i}
          style={{
            width: dims.w,
            height: dims.h,
            backgroundColor: i < filled ? CERTAINTY_MARK : SURFACE.ruleStrong,
          }}
        />
      ))}
    </span>
  );
}
