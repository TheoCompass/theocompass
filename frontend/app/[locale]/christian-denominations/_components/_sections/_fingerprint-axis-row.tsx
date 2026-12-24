import { ChevronDown } from "lucide-react";
import {
  AXIS_LABELS,
} from "../../_constants";
import {
  axisPosition,
  formatSigned,
  getGapStyle,
  getLeanAdverb,
  railGeometry,
} from "../../_helpers";
export function AxisRow({
  axis,
  userScore,
  compareScore,
  compareName,
  isZoomed,
  delay,
  onToggle,
}: {
  axis: string;
  userScore: number | undefined;
  compareScore?: number;
  compareName?: string;
  isZoomed: boolean;
  delay: number;
  onToggle: () => void;
}) {
  const labels = AXIS_LABELS[axis];
  if (!labels || userScore === undefined || userScore === null) return null;
  const isInverted = labels.invert === true;
  const mine = axisPosition(userScore, isInverted);
  const userPct = mine.pct;
  const signed = mine.signed;
  const isNeutral = signed === 0;
  const isLeft = userPct < 50 && !isNeutral;
  const leanPole = isLeft ? labels.left : labels.right;
  const otherLabel = isLeft ? labels.right : labels.left;
  const leanAdverb = getLeanAdverb(userScore);
  const hasCompare = compareScore !== undefined;
  const theirs = axisPosition(compareScore ?? 0, isInverted);
  const comparePct = hasCompare ? theirs.pct : 0;
  const compareSigned = theirs.signed;
  const gap = hasCompare ? Math.round(Math.abs(userScore - (compareScore ?? 0))) : null;
  const gapStyle = gap === null ? null : getGapStyle(gap);
  const gapUnits = hasCompare ? Math.round(Math.abs(signed - compareSigned)) : null;
  const rail = railGeometry(userPct);
  const gapLeft = hasCompare ? Math.min(userPct, comparePct) : 0;
  const gapWidth = hasCompare ? Math.abs(userPct - comparePct) : 0;
  return (
    <div
      className={`deck-row transition-colors ${
        isZoomed ? "bg-cerulean-100/70" : "hover:bg-cerulean-100/70"
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isZoomed}
        aria-label={`${labels.left} versus ${labels.right}. You sit at ${formatSigned(signed)}${
          isNeutral ? ", at the midpoint" : `, leaning ${leanAdverb} toward ${leanPole}`
        }.${
          hasCompare && gapStyle && compareName && gapUnits !== null
            ? ` ${compareName} sits at ${formatSigned(compareSigned)}: ${gapStyle.label}, ${gapUnits} points apart.`
            : ""
        } Open for both definitions.`}
        className="block w-full px-3.5 py-4 text-left"
      >
        <span className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 text-control leading-snug font-semibold text-ink">
            {labels.left}
          </span>
          <span className="min-w-0 text-right text-control leading-snug font-semibold text-ink">
            {labels.right}
          </span>
        </span>

        <span
          className="relative mt-1 block h-6 animate-rail-open"
          style={{ animationDelay: `${delay}ms` }}
        >
          <span className="absolute inset-x-2 inset-y-0">
            <span className="groove rail-slot absolute inset-x-0 top-1/2 h-2.5 -translate-y-1/2 rounded-full bg-cerulean-200" />
            <span className="absolute inset-y-1 left-1/2 w-px -translate-x-1/2 bg-cerulean-300" />
            {hasCompare && gapStyle && (
              <span
                className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full transition-[left,width] duration-300 ease-out"
                style={{
                  left: `${gapLeft}%`,
                  width: `${gapWidth}%`,
                  backgroundColor: gapStyle.hex,
                  opacity: 0.45,
                }}
              />
            )}
            <span
              className="rail-reach absolute top-1/2 h-2 -translate-y-1/2 rounded-full transition-[left,width] duration-300 ease-out"
              data-flip={rail.flip ? "" : undefined}
              style={{
                left: `${rail.left}%`,
                width: `${rail.width}%`,
                backgroundSize: `${rail.sweep}% 100%`,
              }}
            />
            <span
              className="rail-marker absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-[left,background-color,border-color] duration-300 ease-out"
              style={{
                left: `${userPct}%`,
                backgroundColor: rail.reachHex,
                borderColor: rail.reachHex,
              }}
            />
            {hasCompare && gapStyle && (
              <span
                className="rail-marker absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 transition-[left] duration-300 ease-out"
                style={{
                  left: `${comparePct}%`,
                  backgroundColor: gapStyle.hex,
                  borderColor: gapStyle.hex,
                }}
              />
            )}
          </span>
        </span>

        <span className="mt-0.5 flex items-baseline justify-between gap-2">
          <span className="min-w-0 text-meta text-ink-muted">{labels.desc}</span>
          <span className="flex shrink-0 items-center gap-1">
            <span className="num text-meta font-semibold text-ink">
              {formatSigned(signed)}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={`h-3 w-3 text-ink-muted transition-transform ${
                isZoomed ? "rotate-180" : ""
              }`}
              strokeWidth={1.75}
            />
          </span>
        </span>

        {hasCompare && gapStyle && gapUnits !== null && (
          <span
            className="mt-1 flex items-center gap-1 text-meta font-medium"
            style={{ color: gapStyle.hex }}
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0"
              style={{ backgroundColor: gapStyle.hex }}
            />
            {gapUnits} apart &middot; {gapStyle.label}
          </span>
        )}
      </button>

      {isZoomed && (
        <div className="px-3.5 pb-4 text-control leading-relaxed">
          {labels.poles && (
            <dl className="border-b border-rule pb-2">
              <div>
                <dt className="meta text-ink-soft">
                  {labels.left}
                </dt>
                <dd className="mt-0.5 text-ink-muted">{labels.poles.left}</dd>
              </div>
              <div className="mt-1.5">
                <dt className="meta text-ink-soft">
                  {labels.right}
                </dt>
                <dd className="mt-0.5 text-ink-muted">{labels.poles.right}</dd>
              </div>
            </dl>
          )}
          <p className="mt-2 text-ink-muted">
            {isNeutral ? (
              <>
                You sit at the midpoint, between{" "}
                <strong className="font-semibold text-ink">{labels.left}</strong> and{" "}
                <strong className="font-semibold text-ink">{labels.right}</strong>.
              </>
            ) : (
              <>
                You sit at{" "}
                <strong className="num font-semibold text-ink">{formatSigned(signed)}</strong>,
                leaning <strong className="font-semibold text-ink">{leanAdverb}</strong> toward{" "}
                <strong className="font-semibold text-ink">{leanPole}</strong>, away from{" "}
                {otherLabel}.
              </>
            )}
          </p>
          {hasCompare && (
            <p className="mt-1 text-ink-muted">
              <strong className="font-semibold text-ink">{compareName}</strong> sits at{" "}
              <strong className="num font-semibold text-ink">{formatSigned(compareSigned)}</strong>:{" "}
              <strong className="font-semibold" style={{ color: gapStyle?.hex }}>
                {gapStyle?.label}
              </strong>
              .
            </p>
          )}
        </div>
      )}
    </div>
  );
}
