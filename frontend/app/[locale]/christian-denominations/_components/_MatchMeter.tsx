import { formatMatchScore, getTierStyle } from "../_helpers";

/**
 * A recessed track, a tier-coloured rod in it, and a tabular score. The whole
 * visual language for "how well does this match" — replaces the tier badges,
 * gradient bars and coloured pills.
 *
 * The track is `cerulean-100`, not a neutral rule, so the bar reads as "how much
 * blue" — and the faintest tier stays visible against it. `cerulean-200` is the
 * rail's slot colour and is not the track here: the light tier sits too close to
 * it to read as a fill at 8px.
 *
 * The depth is the fingerprint rail's, at meter scale: `.groove` recesses the
 * track, `--progress-fill-shadow` (via `.gauge-fill`) gives the fill its own
 * cross-section, so the rod sits *in* the channel rather than on it. Both are
 * constant-thickness measurements, so the shade encodes nothing and length is
 * still the only thing stated — see the Depth section of docs/DESIGN_SYSTEM.md.
 */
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
  /**
   * Milliseconds to wait before the bar fills. Lets a list cascade top-down;
   * it also leaves the bar empty (not merely static) until then, because the
   * fill is a `both`-filled animation. Keep it under ~400ms.
   */
  delay?: number;
}) {
  const tier = getTierStyle(score);
  // Bars are the main way a phone user compares ranks, so they need real
  // weight: 8px for list rows, 10px for the top match, 12px where the bar is
  // the only gauge on screen. Thinner than 8px was unreadable in sunlight.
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
