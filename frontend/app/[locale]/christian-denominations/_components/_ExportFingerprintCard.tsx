"use client";

import { FINGERPRINT_COLUMNS, AXIS_LABELS } from "../_constants";
import { axisPosition, formatSigned, modeLabel, railGeometry } from "../_helpers";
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
 * mirrors `FingerprintPanel`'s `AxisRow` element for element: the two poles at
 * `control` in sentence case, both `ink` at 600, pushed out to the two ends of
 * the rail they label; the `.groove .rail-slot` track on `cerulean-200` with the
 * `.rail-reach` riding inside it - the axis's own sweep, teal at the centre line,
 * light blue at 30% of the half-track, blue at 65%, red at the pole, faded
 * between those stops rather than cut into bands - and the knob standing on its
 * end, filled and ringed in the colour the sweep has at that point (mixed by
 * `railSweepColor`, the same stops the gradient runs through), on
 * `.rail-marker`'s contact shadow; then
 * the axis's sentence as a `meta` caption with your score beside it, on the line
 * the panel's chevron also sits on.
 *
 * The two surfaces now agree down to the shadows, which is the point of this
 * paragraph. The rail's layers used to be `background-image`s here and
 * `box-shadow`s there, on the belief that the rasteriser behind this card dropped
 * `box-shadow`. It does not: `lib/export-capture` runs the fork's context
 * renderer at two device pixels per CSS pixel, so these classes print exactly the
 * shadow, the recess and the reach the panel draws, and there is no second set of
 * values to keep in step. That is load-bearing, because at 1:1 the same renderer
 * is what made a downloaded PNG look softer than the page it came from - a 960px
 * frame upscaled by every retina screen that opened it - and on 2.0.2 at
 * `scale: 2` it halved every shadow, which is why the capture was pinned to 1:1
 * for as long as it was. What this card still cannot carry is a transition -
 * nothing here has one, and a saved frame has no time axis to animate on.
 *
 * Left out are the four things that need a pointer or a hover: the chevron, the
 * comparison diamond, the row tint, and the expanded description.
 *
 * The intro carries one sentence and no legend. It used to carry a fill key as
 * well - "the fill steps teal → blue → red as a lean grows" - which named the
 * four stops of a ramp the reader is looking at, on rows that already wear their
 * own step on the knob. A saved image cannot be hovered into explaining itself,
 * but it does not need the picture narrated back to it either.
 *
 * Rows are separated the way the panel separates them: each row opens on the
 * same `.deck-row` falloff - 6% navy across its top edge, spent in 10px, nothing
 * closing it underneath - because the two surfaces are read as one design, and a
 * line the screen does not have is a line the reader has to reconcile. This card
 * drew a 2px `rule-strong` under each axis for years as the print-safe choice;
 * it went the same way as the panel's seam. The falloff lands under the padding
 * and not under the type: 6px of top padding against a 10px gradient, with the
 * poles' caps starting below even that, so no word is drawn on more than about
 * 1% navy and the glyphs themselves sit on white. The card's own `pb-1` foot
 * keeps the last edge off the rounded bottom corners. The padding does not travel
 * with it - seven rows a column have to fit a phone's width here, so a row keeps
 * `px-3 py-1.5` instead of the panel's 16px.
 */
function AxisRow({
  axis,
  score,
}: {
  axis: string;
  score: number | undefined;
}) {
  const labels = AXIS_LABELS[axis];
  if (!labels || score === undefined || score === null) return null;

  const isInverted = labels.invert === true;
  // Same mapping as the in-app panel: the dot and the numeral come from one
  // function, so the PNG cannot drift from the screen.
  const { pct, signed } = axisPosition(score, isInverted);
  // Bar grows from the centre (neutral) toward the pole you lean to, and the knob
  // is filled with the band it lands in. Both come from `railGeometry`, the same
  // call the panel makes, so the saved roll cannot drift from the screen. The
  // direction is an attribute so the element that animates `left` stays unmirrored.
  const rail = railGeometry(pct);

  return (
    <div className="deck-row px-3 py-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 text-control leading-snug font-semibold text-ink">
          {labels.left}
        </span>
        <span className="min-w-0 text-right text-control leading-snug font-semibold text-ink">
          {labels.right}
        </span>
      </div>

      {/* Inset 8px at each end, as on screen: the knob at either pole lands flush
          on the track instead of hanging over the row. */}
      <div className="relative mt-1 h-6">
        <div className="absolute inset-x-2 inset-y-0">
          <div className="groove rail-slot absolute inset-x-0 top-1/2 h-2.5 -translate-y-1/2 rounded-full bg-cerulean-200" />
          <div className="absolute inset-y-1 left-1/2 w-px -translate-x-1/2 bg-cerulean-300" />
          <div
            className="rail-reach absolute top-1/2 h-2 -translate-y-1/2 rounded-full"
            data-flip={rail.flip ? "" : undefined}
            style={{
              left: `${rail.left}%`,
              width: `${rail.width}%`,
              backgroundSize: `${rail.sweep}% 100%`,
            }}
          />
          <div
            className="rail-marker absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
            style={{
              left: `${pct}%`,
              backgroundColor: rail.reachHex,
              borderColor: rail.reachHex,
            }}
          />
        </div>
      </div>

      {/* The axis's sentence under the rail, with the score. A saved image has no
          hover and no tap, so the caption carries on its own what the row is
          about, and it is the band the panel prints it on. Tucked 2px under the
          rail, as on screen: the rail is the instrument, and the row's air is
          its padding. */}
      <div className="mt-0.5 flex items-baseline justify-between gap-2">
        <span className="min-w-0 text-meta text-ink-muted">{labels.desc}</span>
        <span className="num shrink-0 text-meta font-semibold text-ink">
          {formatSigned(signed)}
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
          Your position on each dimension. The bar shows how far you sit from the
          midpoint; the dot is where you landed.
        </p>
        {/* A saved image cannot be explained by a hover, and an axis called
            "Orthodox" reads as a verdict unless it is denied once, plainly. The
            fill key that used to follow this line is gone: the rails below are
            the ramps it described, so it narrated what the reader can already
            see. */}
        <p className="mx-auto mt-1 max-w-xl text-meta leading-relaxed text-ink-muted">
          Every rail is a spectrum, not a grade.
        </p>
        {/* A saved file cannot be explained by hovering, so the scale is stated
            once: the sign names the end you lean to, the magnitude how far. */}
        <p className="num mx-auto mt-1 text-meta text-ink-muted">
          -100 left pole &middot; 0 neutral &middot; +100 right pole
        </p>
      </div>

      {/* ─── CATEGORIES ───
          The same two stacks as the panel, split by `FINGERPRINT_COLUMNS`, so
          the saved image cannot disagree with what the reader just saw:
          fourteen full-width rails is a different diagram, and four cards in a
          grid put blank bands under the short ones (Practice, Conviction).
          The tracks stay a grid because two fixed 50% columns are what the
          rasteriser lays out reliably; the cards stack flow-style on bottom
          margins rather than flex `gap`, for the same reason. The cluster and
          the separation follow the panel - same 4px/2px gaps inside a row, same
          `.deck-row` falloff on every axis - and only the padding above and
          below each row is smaller here: the panel asks 16px because the reader
          is scrolling one column, while this image shows fourteen axes at once
          and is read whole rather than row by row. Nothing closes a row, so the
          `px-3` that used to pad this column sits on each row instead, where it
          keeps the names off the card frame without cutting the edge short of
          it. */}
      <div className="border-b border-rule bg-paper px-8 py-6">
        <div className="grid grid-cols-2 items-start gap-3">
          {FINGERPRINT_COLUMNS.map((column) => (
            <div key={column[0].key} className="min-w-0">
              {column.map(({ key: catKey, data: catData }) => (
                <section key={catKey} className="card mb-3 last:mb-0">
                  {/* Same label as the panel's group heading: the caps line, with the
                      axis count opposite. No description - the row titles beneath it
                      already name the axes, and the PNG has no room to repeat them. */}
                  <div className="flex items-baseline justify-between gap-3 border-b border-rule px-3.5 py-2">
                    <p className="meta">{catData.label}</p>
                    <p className="meta num">{catData.axes.length} axes</p>
                  </div>
                  <div className="pb-1">
                    {catData.axes.map((axis) => (
                      <AxisRow key={axis} axis={axis} score={exportCoords[axis]} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ))}
        </div>
      </div>
    </ExportFrame>
  );
}