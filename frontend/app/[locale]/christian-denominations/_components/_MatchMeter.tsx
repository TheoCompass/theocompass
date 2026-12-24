import { formatMatchScore, getTierStyle } from "../_helpers";
export function MatchMeter({
  score,
  showNumber = true,
  size = "md",
  className = "",
  delay = 0,
}: {
  score: number;
  showNumber?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
  delay?: number;
}) {
  const tier = getTierStyle(score);
  const height = size === "lg" ? "h-3" : size === "sm" ? "h-2" : "h-2.5";
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <div className={`groove relative ${height} w-full overflow-hidden rounded-full bg-cerulean-100`}>
        {/* `transition-[width]` alone was here first, but on mount there is no
            previous width to transition from, so the bar simply appeared full.
            The clip-path animation handles the arrival; the width transition
            still glides when a score changes without a remount. */}
        <div
          className="gauge-fill h-full rounded-full transition-[width] duration-500 ease-out animate-bar-grow"
          style={{
            width: `${Math.max(0, Math.min(100, score))}%`,
            backgroundColor: tier.hex,
            animationDelay: `${delay}ms`,
          }}
        />
      </div>
      {showNumber && (
        <span
          className={`num shrink-0 font-semibold text-ink ${
            size === "lg" ? "text-heading" : "text-control"
          }`}
        >
          {formatMatchScore(score)}
          <span className="font-normal text-ink-muted">%</span>
        </span>
      )}
    </div>
  );
}
