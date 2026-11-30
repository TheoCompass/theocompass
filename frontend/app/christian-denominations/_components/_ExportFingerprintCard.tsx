"use client";

import { CONVICTION_LEVELS, CONVICTION_RAMP } from "../../../lib/palette";
import { FINGERPRINT_CATEGORIES, AXIS_LABELS } from "../_constants";
import { getConvictionStyle, axisPosition, formatSigned, modeLabel } from "../_helpers";
import ExportFrame from "./_ExportFrame";

export interface ExportFingerprintCardProps {
  userCoords: Record<string, number>;
  userTolerance: number;
  userCertainty: number;
  selectedMode: "quick" | "standard" | "deep" | null;
  questionCount: number;
  onRef: (el: HTMLDivElement | null) => void;
}

/**
 * One axis, drawn the way the results page draws it.
 *
 * The export used to invent its own chart - a flat rail, a dot on it, and the
 * pole names pressed against the far edges - so the PNG and the panel it was
 * exported from were two different pictures of the same fourteen numbers. This
 * mirrors `FingerprintPanel`'s `AxisRow` band for band: the axis's name at
 * `control` with your score beside it, the rail, then the two poles underneath
 * it, and only the pole you lean to carrying its gloss.
 *
 * Left out are the three things that need a pointer: the chevron, the
 * comparison diamond and the expanded description.
 */
function AxisRow({ axis, score }: { axis: string; score: number | undefined }) {
  const labels = AXIS_LABELS[axis];
  if (!labels || score === undefined || score === null) return null;

  const isInverted = labels.invert === true;
  // Same mapping as the in-app panel: the dot and the numeral come from one
  // function, so the PNG cannot drift from the screen.
  const { pct, signed } = axisPosition(score, isInverted);
  const isNeutral = signed === 0;
  const isLeft = pct < 50 && !isNeutral;
  const isRight = pct > 50 && !isNeutral;
  const conviction = getConvictionStyle(score);
  // Bar grows from the centre (neutral) toward the pole you lean to.
  const barLeft = Math.min(pct, 50);
  const barWidth = Math.abs(pct - 50);

  return (
    <div className="border-b border-rule py-1.5 last:border-b-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 text-control font-medium leading-snug text-ink">
          {labels.desc}
        </span>
        <span className="num shrink-0 text-meta font-semibold text-ink">
          {formatSigned(signed)}
        </span>
      </div>

      <div className="relative mt-1 h-6">
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-cerulean-100" />
        <div className="absolute inset-y-1 left-1/2 w-px -translate-x-1/2 bg-cerulean-300" />
        <div
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full"
          style={{ left: `${barLeft}%`, width: `${barWidth}%`, backgroundColor: conviction.hex }}
        />
        <div
          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-paper"
          style={{ left: `${pct}%`, backgroundColor: conviction.hex }}
        />
      </div>

      {/* The poles under the rail, the leaning one glossed: a saved image with no
          hover and no tap still has to say what "Orthodox" means on this rail,
          but it does not need four 10px lines per axis to do it. */}
      <div className="mt-1 flex items-start justify-between gap-2">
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
      </div>
    </div>
  );
}

export default function ExportFingerprintCard({
  userCoords,
  userTolerance,
  userCertainty,
  selectedMode,
  questionCount,
  onRef,
}: ExportFingerprintCardProps) {
  const exportCoords: Record<string, number> = {
    ...userCoords,
    tolerance: userTolerance,
    certainty: userCertainty,
  };

  const now = new Date();
  const timestamp = now.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <ExportFrame
      ref={onRef}
      artefact="Fingerprint Report"
      modeLabel={modeLabel(selectedMode)}
      questionCount={questionCount}
      timestamp={timestamp}
    >
      {/* ─── INTRO ─── */}
      <div className="chart-grid border-b border-rule bg-paper-raised px-10 py-6 text-center">
        <p className="meta">Your 14-axis theological fingerprint</p>
        <p className="mx-auto mt-2 max-w-xl text-body leading-relaxed text-ink-soft">
          Your position on each dimension, with a plain-language gloss under the pole you
          lean to. The bar shows how far you sit from the midpoint; the dot is where you
          landed.
        </p>
        {/* A saved image cannot be explained by a hover, and an axis called
            "Orthodox" reads as a verdict unless it is denied once, plainly. */}
        <p className="mx-auto mt-1 max-w-xl text-meta leading-relaxed text-ink-muted">
          Every rail is a spectrum, not a grade: neither end is the more faithful one.
        </p>
        {/* A saved file cannot be explained by hovering, so the scale is stated
            once: the sign names the end you lean to, the magnitude how far. */}
        <p className="num mx-auto mt-1 text-meta text-ink-muted">
          -100 left pole &middot; 0 neutral &middot; +100 right pole
        </p>

        {/* The same four names, in the same descending order as the panel's own
            key, and read straight off the ramp the rails are drawn from. */}
        <div className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1">
          {[3, 2, 1, 0].map((index) => (
            <span key={index} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-rule-strong"
                style={{ backgroundColor: CONVICTION_RAMP[index] }}
              />
              <span className="text-meta text-ink-soft">{CONVICTION_LEVELS[index]}</span>
            </span>
          ))}
        </div>
      </div>

      {/* ─── CATEGORIES ───
          Four cards in two columns, because that is how the panel shows them:
          fourteen full-width rails is a different diagram. */}
      <div className="border-b border-rule bg-paper px-8 py-6">
        <div className="grid grid-cols-2 items-start gap-3">
          {Object.entries(FINGERPRINT_CATEGORIES).map(([catKey, catData]) => (
            <section key={catKey} className="card">
              {/* Same label as the panel's group heading: the caps line, with the
                  axis count opposite. No description - the row titles beneath it
                  already name the axes, and the PNG has no room to repeat them. */}
              <div className="flex items-baseline justify-between gap-3 border-b border-rule px-3.5 py-2">
                <p className="meta">{catData.label}</p>
                <p className="meta num">{catData.axes.length} axes</p>
              </div>
              <div className="px-3 pb-1 pt-0.5">
                {catData.axes.map((axis) => (
                  <AxisRow key={axis} axis={axis} score={exportCoords[axis]} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </ExportFrame>
  );
}