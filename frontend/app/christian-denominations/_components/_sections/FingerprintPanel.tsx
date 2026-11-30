"use client";

import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import {
  CoordsMap,
  axisPosition,
  formatSigned,
  getConvictionStyle,
  getGapStyle,
} from "../../_helpers";
import { AXIS_LABELS, FINGERPRINT_AXIS_COUNT, FINGERPRINT_CATEGORIES } from "../../_constants";
import { Heading } from "../../../_components/_Heading";

/** A single bipolar axis: the row's title, its signed score, the rail it diverges
 *  from the centre along, and the two poles reading as markings beneath it. */
function AxisRow({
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
  /** Stagger for the rail opening from neutral. Cap around 400ms. */
  delay: number;
  onToggle: () => void;
}) {
  const labels = AXIS_LABELS[axis];
  if (!labels || userScore === undefined || userScore === null) return null;

  const isInverted = labels.invert === true;
  // One mapping for the dot and the numeral. They used to disagree: the dot was
  // always drawn left-to-right, while the numeral printed the raw score, which
  // counts from the right on 13 of the 14 axes.
  const mine = axisPosition(userScore, isInverted);
  const userPct = mine.pct;
  const signed = mine.signed;
  // Neutral is its own case: at exactly 0 both poles are equally near, so
  // bolding one of them, and saying "you lean toward …", was simply false.
  const isNeutral = signed === 0;
  const isLeft = userPct < 50 && !isNeutral;
  const isRight = userPct > 50 && !isNeutral;
  const leanPole = isLeft ? labels.left : labels.right;
  const otherLabel = isLeft ? labels.right : labels.left;

  const hasCompare = compareScore !== undefined;
  const theirs = axisPosition(compareScore ?? 0, isInverted);
  const comparePct = hasCompare ? theirs.pct : 0;
  const compareSigned = theirs.signed;
  // Two gap numbers, deliberately. `gap` is the raw distance the colour bands
  // were tuned on; `gapUnits` is that same distance on the ±100 scale the row
  // quotes. Quoting `gap` next to ±100 numerals would describe a 200-unit rail
  // in 100-unit steps.
  const gap = hasCompare ? Math.round(Math.abs(userScore - (compareScore ?? 0))) : null;
  const gapStyle = gap === null ? null : getGapStyle(gap);
  const gapUnits = hasCompare ? Math.round(Math.abs(signed - compareSigned)) : null;

  const conviction = getConvictionStyle(userScore);
  // Bar grows from the centre (neutral) toward the tradition's pole.
  const barLeft = Math.min(userPct, 50);
  const barWidth = Math.abs(userPct - 50);
  // The stretch of rail between you and the comparison tradition. This is the
  // "how far apart" reading: it used to require tapping the row to reveal a
  // sentence, so a comparison looked like fourteen identical rails.
  const gapLeft = hasCompare ? Math.min(userPct, comparePct) : 0;
  const gapWidth = hasCompare ? Math.abs(userPct - comparePct) : 0;

  return (
    <div className="border-b border-rule last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isZoomed}
        aria-label={`${labels.left} versus ${labels.right}.${
          labels.hints
            ? ` ${labels.left} means ${labels.hints.left}; ${labels.right} means ${labels.hints.right}.`
            : ""
        } You sit at ${formatSigned(signed)}${
          isNeutral ? ", at the midpoint" : `, toward ${leanPole}`
        }.${
          hasCompare && gapStyle && compareName && gapUnits !== null
            ? ` ${compareName} sits at ${formatSigned(compareSigned)}: ${gapStyle.label}, ${gapUnits} points apart.`
            : ""
        } Open for both definitions.`}
        className="block w-full py-2 text-left transition-colors hover:bg-cerulean-50/50"
      >
        {/* The axis's name is the row's title and its only sentence-case line:
            `control` is the middle rung the panel used to skip, so the eye has
            something to land on between the 11px chrome and the 10px markings.
            The score sits with it, and the chevron is the whole open cue - the
            word "Details" and its dotted underline were printed 14 times. */}
        <span className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 text-control font-medium leading-snug text-ink">
            {labels.desc}
          </span>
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

        {/* A taller rail with a real marker. A 3px hairline told you the value
            but never where the dot was sitting. It opens outward from the
            centre line on mount: the markers arrive from neutral, which is
            exactly what the signed −100…0…+100 scale claims. */}
        <span
          className="relative mt-1 block h-6 animate-rail-open"
          style={{ animationDelay: `${delay}ms` }}
        >
          <span className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-cerulean-100" />
          <span className="absolute inset-y-1 left-1/2 w-px -translate-x-1/2 bg-cerulean-300" />
          {/* The gap itself, drawn behind both markers. */}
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
            className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full transition-[left,width] duration-300 ease-out"
            style={{
              left: `${barLeft}%`,
              width: `${barWidth}%`,
              backgroundColor: conviction.hex,
            }}
          />
          <span
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-paper transition-[left] duration-300 ease-out"
            style={{ left: `${userPct}%`, backgroundColor: conviction.hex }}
          />
          {hasCompare && (
            /* Hollow navy diamond: the severity colour belongs to the gap, so
               the marker itself must not read as "red = divergent". */
            <span
              className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-cerulean-900 bg-paper-raised transition-[left] duration-300 ease-out"
              style={{ left: `${comparePct}%` }}
            />
          )}
        </span>

        {/* Poles sit UNDER the rail as instrument markings, and only the pole
            this row is speaking about keeps its gloss: "Orthodox" alone reads
            as a tradition or as "correct", so the lean says which sense it
            means. Four 10px lines under every one of fourteen rows was the
            wall this panel used to be. At the midpoint both are stated,
            because neither is the one being leaned to. */}
        <span className="mt-1 flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span
              className={`caps block text-micro ${
                isLeft ? "font-semibold text-ink" : "text-ink-muted"
              }`}
            >
              {labels.left}
            </span>
            {labels.hints && (isLeft || isNeutral) && (
              <span className="block text-micro leading-tight text-ink-muted">
                {labels.hints.left}
              </span>
            )}
          </span>
          <span className="min-w-0 text-right">
            <span
              className={`caps block text-micro ${
                isRight ? "font-semibold text-ink" : "text-ink-muted"
              }`}
            >
              {labels.right}
            </span>
            {labels.hints && (isRight || isNeutral) && (
              <span className="block text-micro leading-tight text-ink-muted">
                {labels.hints.right}
              </span>
            )}
          </span>
        </span>

        {/* Always-on verdict: colour and words, no tap required. One cluster on
            the left, where the row's own text starts - it used to be split to
            both edges, which made the eye travel the full width for a phrase. */}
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
        <div className="mb-2 rounded-card border border-rule bg-cerulean-50 px-3 py-2.5 text-body leading-relaxed">
          {/* Both ends, in full. The row's title names the axis; these two
              sentences say what each pole actually teaches, so a reader can
              place themselves without leaving the results. */}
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
                leaning toward <strong className="font-semibold text-ink">{leanPole}</strong>, away
                from {otherLabel}.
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

/**
 * The 14-axis theological fingerprint.
 *
 * Each row leads with the axis's name at `control` - the only 13px
 * sentence-case line in the panel - with the signed score beside it, so the
 * index of the fourteen is scannable. The poles are instrument markings under
 * the rail and only the pole a row is speaking about keeps its gloss, which is
 * what stopped this being a wall of 10px text. Group headings are the shared
 * `.meta` caps line, so a group reads as a label rather than as a competing
 * 13px title, and the four of them are real `h3`s in the outline.
 *
 * Nothing collapses: the seven rows per column fit, and an accordion that starts
 * open just asks the reader to trust that it stays open. Two columns only from
 * lg, where the rails are still wide enough to read.
 */
export function FingerprintPanel({
  userCoords,
  expandedAxis,
  onSetExpandedAxis,
  compareDenomId,
  onSetCompareDenomId,
  allCoordinates,
  activeOnly,
}: {
  /** Includes the derived `tolerance` and `certainty` axes. */
  userCoords: Record<string, number>;
  expandedAxis: string | null;
  onSetExpandedAxis: (axis: string | null) => void;
  compareDenomId: string | null;
  onSetCompareDenomId: (id: string | null) => void;
  allCoordinates: CoordsMap;
  activeOnly: boolean;
}) {
  const categoryEntries = Object.entries(FINGERPRINT_CATEGORIES);
  const compareDenom =
    compareDenomId !== null ? allCoordinates.get(compareDenomId) : undefined;

  /**
   * Per-axis gap against the comparison tradition.
   *
   * The rails carry this now (a coloured band plus a delta line), and the
   * summary strip below turns it into one sentence: before, fourteen axes of
   * comparison were invisible until you tapped each one open.
   */
  const compareAxes = useMemo(() => {
    const rows: {
      axis: string;
      gap: number;
      units: number;
      hex: string;
      label: string;
      tone: string;
    }[] = [];
    if (!compareDenom?.dimCoords) return rows;
    categoryEntries.forEach(([, catData]) => {
      catData.axes.forEach((axis) => {
        const mine = userCoords[axis];
        const theirs = compareDenom.dimCoords?.[axis];
        if (mine === undefined || mine === null) return;
        if (theirs === undefined || theirs === null) return;
        const invert = AXIS_LABELS[axis]?.invert === true;
        const gap = Math.round(Math.abs(mine - theirs));
        // Distance on the ±100 scale, so it matches the two numerals the row
        // prints. The colour still comes from the raw gap above.
        const units = Math.round(
          Math.abs(axisPosition(mine, invert).signed - axisPosition(theirs, invert).signed)
        );
        const style = getGapStyle(gap);
        rows.push({ axis, gap, units, hex: style.hex, label: style.label, tone: style.tone });
      });
    });
    return rows;
    // categoryEntries is derived from a module constant, so it is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compareDenom, userCoords]);

  const compareStats = useMemo(() => {
    if (compareAxes.length === 0) return null;
    const count = (tone: string) => compareAxes.filter((row) => row.tone === tone).length;
    return {
      total: compareAxes.length,
      aligned: count("aligned"),
      moderate: count("moderate"),
      divergent: count("divergent"),
    };
  }, [compareAxes]);

  return (
    <div className="animate-fade-in">
      <div className="border-b border-rule pb-2">
        <Heading level={2} className="text-ink">Theological fingerprint</Heading>
        <p className="mt-0.5 text-body text-ink-soft">
          Your position on {FINGERPRINT_AXIS_COUNT} axes, grouped by area. Every rail is a
          spectrum, not a grade — neither end is the more faithful one.
        </p>
        {/* The scale, stated once. Rows print a signed number with no unit, and
            this line is what replaced the fourteen "Details" cues. */}
        <p className="mt-1 text-meta text-ink-muted">
          <span className="num">-100</span> at the left pole, <span className="num">+100</span>{" "}
          at the right. Open any axis for both definitions.
        </p>
      </div>

      <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <label htmlFor="compare-denomination" className="meta block">
            Compare against
          </label>
          <select
            id="compare-denomination"
            value={compareDenomId ?? ""}
            onChange={(event) => {
              const value = event.target.value;
              onSetCompareDenomId(value === "" ? null : value);
            }}
            className="field mt-1 w-full px-2.5 py-1.5 text-control text-ink-soft md:w-72"
          >
            <option value="">— None —</option>
            {allCoordinates.size > 0 ? (
              Array.from(allCoordinates.entries())
                .filter(([, data]) => !activeOnly || data.isActive !== false)
                .sort((a, b) => a[1].name.localeCompare(b[1].name))
                .map(([id, data]) => (
                  <option key={id} value={id}>
                    {data.name}
                  </option>
                ))
            ) : (
              <option value="" disabled>
                Loading traditions…
              </option>
            )}
          </select>
        </div>

        {/* The key only exists when there is something to key. Both markers are
            already legible on their own when nothing is compared, so printing
            "You" beside an empty legend was a rule and two words of noise. */}
        {compareDenomId && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-rule pt-2 text-meta md:border-t-0 md:pt-0">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-paper bg-cerulean-900" />
              <span className="text-ink-muted">You</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rotate-45 border-2 border-cerulean-900 bg-paper-raised" />
              <span className="max-w-[9rem] truncate text-ink-muted">
                {compareDenom?.name ?? "Comparison"}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* Comparison, summarised: the answer you used to need 14 taps to find. */}
      {compareStats && compareDenom && (
        <div
          key={compareDenom.name}
          className="card shadow-plate mt-3 animate-fade-in p-2.5 sm:p-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-control text-ink-soft">
              You and <strong className="font-semibold text-ink">{compareDenom.name}</strong>
            </p>
          </div>
          <div className="mt-1.5 flex h-2 gap-px" aria-hidden="true">
            {compareAxes.map((row) => (
              <span key={row.axis} className="flex-1" style={{ backgroundColor: row.hex }} />
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-meta text-ink-muted">
            <span>
              <strong className="num font-semibold text-ink">{compareStats.aligned}</strong> of{" "}
              {compareStats.total} aligned
            </span>
            <span>
              <strong className="num font-semibold text-ink">{compareStats.moderate}</strong>{" "}
              moderate
            </span>
            <span>
              <strong className="num font-semibold text-ink">{compareStats.divergent}</strong>{" "}
              diverging
            </span>
          </div>
        </div>
      )}

      <div className="mt-3 grid grid-cols-1 gap-2 md:gap-3 lg:grid-cols-2">
        {categoryEntries.map(([catKey, catData], catIndex) => {
          const headerId = `fingerprint-header-${catKey}`;

          return (
            <section key={catKey} aria-labelledby={headerId} className="card shadow-plate self-start">
              {/* A label, not a title: the shared `.meta` caps line is what the
                  other results surfaces use for a group name, and at 11px it
                  cannot be mistaken for the 13px row titles beneath it. The
                  axis count answers "how many are in here" without a tap. */}
              <Heading
                level={3}
                size="label"
                id={headerId}
                className="flex items-baseline justify-between gap-3 border-b border-rule px-3.5 py-2"
              >
                <span>{catData.label}</span>
                <span className="num">{catData.axes.length} axes</span>
              </Heading>

              <div className="px-3 pb-1 pt-0.5">
                {catData.axes.map((axis, rowIndex) => (
                  <AxisRow
                    key={axis}
                    axis={axis}
                    userScore={userCoords[axis]}
                    compareScore={compareDenom?.dimCoords?.[axis]}
                    compareName={compareDenom?.name}
                    isZoomed={expandedAxis === axis}
                    delay={catIndex * 40 + rowIndex * 50}
                    onToggle={() =>
                      onSetExpandedAxis(expandedAxis === axis ? null : axis)
                    }
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

