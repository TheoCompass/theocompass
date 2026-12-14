"use client";

import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import {
  CoordsMap,
  axisPosition,
  formatSigned,
  getGapStyle,
  getLeanAdverb,
  railGeometry,
} from "../../_helpers";
import {
  AXIS_LABELS,
  FINGERPRINT_AXIS_COUNT,
  FINGERPRINT_CATEGORIES,
  FINGERPRINT_COLUMNS,
} from "../../_constants";
import { Heading } from "../../../_components/_Heading";
import { DenominationPicker, type DenominationChoice } from "../_DenominationPicker";

/** A single bipolar axis: the two poles it is a choice between, the rail they
 *  span, and the axis's sentence reading as a gloss on the pair. */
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
  // claiming a lean in the copy ("you lean toward …") was simply false.
  const isNeutral = signed === 0;
  const isLeft = userPct < 50 && !isNeutral;
  const leanPole = isLeft ? labels.left : labels.right;
  const otherLabel = isLeft ? labels.right : labels.left;
  // How hard the lean reads, as the word the opened sentence says out loud and
  // as the band the knob is filled with. One table (`LEAN_STEPS`), so the word
  // and the colour cannot disagree about the same row.
  const leanAdverb = getLeanAdverb(userScore);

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

  // Bar grows from the centre (neutral) toward the tradition's pole, and the
  // knob is filled with the band it lands in. One derivation, shared with the
  // export card, so the PNG cannot drift from the screen.
  const rail = railGeometry(userPct);
  // The stretch of rail between you and the comparison tradition. This is the
  // "how far apart" reading: it used to require tapping the row to reveal a
  // sentence, so a comparison looked like fourteen identical rails.
  const gapLeft = hasCompare ? Math.min(userPct, comparePct) : 0;
  const gapWidth = hasCompare ? Math.abs(userPct - comparePct) : 0;

  return (
    /* The wrapper owns the ground, and that is the whole point of it. The tint
       used to sit on the button, and the expanded definitions below are that
       button's sibling - so an open row was a filled header, a 12px gap, and a
       paler box, which read as two rows stacked rather than as one row opened.
       One element now paints the deck edge (`.deck-row`) and the hover or open
       tint, and both children keep their own ground transparent, so the state
       runs from the poles through the definitions. No frame on the wrapper: the
       row's own ground is the edge, and the horizontal padding lives on the
       children for the same reason: a fill 14px short of the frame reads as a
       patch floating in the card rather than as a row. */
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
        {/* The pair leads the row because it is what the axis is a choice
            between - "Critical" or "Literal" - and the sentence that used to
            open the row is a gloss on it. It keeps the rung the title used to
            own (`control`, sentence case) but not its shape: as a pair it pushes
            out to the two ends of the rail it labels, so the first line already
            describes the whole span instead of naming the topic.
            The pair is also the row's loudest line at both ends: `ink` at 600 on
            each pole, never one of them muted. Muting the far end to carry the
            lean was the older shape, and it made half of every pair read as a
            caption - the row is a choice between two names, so both are set at
            full strength. The lean moves to the instrument under them: the bar
            grows from the centre toward the pole you sit nearest, the dot sits
            there, and the signed score says how far. At exactly 0 the row is
            honest without a special case, because neither end claims anything in
            its weight.
            Both spans are `min-w-0`, so a pair short of room wraps to a second
            line rather than clipping a name: the names are the row's content, and
            one more line costs less than a truncated pole. */}
        <span className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 text-control leading-snug font-semibold text-ink">
            {labels.left}
          </span>
          <span className="min-w-0 text-right text-control leading-snug font-semibold text-ink">
            {labels.right}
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
          {/* The rail's own box, inset 8px at each end - half the knob's width -
              so a knob at either pole sits flush on the end of the track rather
              than hanging over the row. Every `%` below is a percentage of this
              inset track. */}
          <span className="absolute inset-x-2 inset-y-0">
            {/* `cerulean-200`, not 100: the row's own hover/open tint is
                `cerulean-100/70` (`#e9f3f2`, 1.13:1 on white), and a track in the
                fill's own colour vanished into it on every row the reader touched.
                At 200 the track still recedes on white (1.37:1) and holds 1.21:1
                against the tint. It takes `.groove` with `.rail-slot` on top -
                the same recess the stance slider's track uses, deepened for a
                10px slot - so the reach sits in it the way liquid does. */}
            <span className="groove rail-slot absolute inset-x-0 top-1/2 h-2.5 -translate-y-1/2 rounded-full bg-cerulean-200" />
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
            {/* The reach: the axis's own sweep, revealed from the centre line -
                `cerulean-200` (the slot itself) at the midpoint, `cerulean-400` at
                30% of the half-track, `cerulean-600` at 65%, `punch` at the pole,
                and every shade between those four mixed in a straight line. It is
                stretched across the half-track rather than across the rod, so a
                point on the axis is the same colour on every row and two reaches
                of equal length can never be two different colours. The stops are
                `RAIL_SWEEP`'s and are the four colours the row already has words
                for (`LEAN_STEPS`), which is why the shade may state position
                again: the word, the knob and the fill are one answer, not two.
                Faded rather than cut, because a cut is a boundary the reader has
                to learn and the ramp is a coordinate they can simply read; the
                knob is mixed from the same stops, so it is still exactly the
                colour of the ground it stands on.
                The first stop being the slot's own teal means the rod leaves the
                centre with no seam, and the rod is recessed, not lit - it sits in
                the slot, on `--progress-fill-shadow` - so the knob is the only
                convex thing on the row. Neutral paints nothing, because a width
                of 0 is a width of 0 whichever way it faces.
                Direction is `data-flip`, not a mirrored class per side: `left`
                and `width` are the animation here, and the attribute leaves the
                element that animates unmirrored. It follows `pct`, not `isLeft`:
                that one also carries the copy's "no lean at the midpoint" rule,
                and this is geometry. `background-size` is the one inline number
                the class cannot know - the half-track in rod widths - and it
                changes per row while the four stops never do. */}
            <span
              className="rail-reach absolute top-1/2 h-2 -translate-y-1/2 rounded-full transition-[left,width] duration-300 ease-out"
              data-flip={rail.flip ? "" : undefined}
              style={{
                left: `${rail.left}%`,
                width: `${rail.width}%`,
                backgroundSize: `${rail.sweep}% 100%`,
              }}
            />
            {/* The knob is the stance slider's thumb at 16px, filled and ringed
                with the sweep's own colour at the rod's tip - the one place on
                the row where the fill is restated at a point, which is what lets
                a reader who never reads the header's key learn the code from
                their own marker. `rail.reachHex` is that colour mixed from the
                same four stops the CSS gradient runs through, so the disc is the
                exact shade of the band under it rather than the nearest step's:
                on a fade the two are visibly apart in the middle of a band.
                Because the ring is now its own colour it cannot be the edge the
                old navy rim was, so the edge is `.rail-marker`'s contact
                shadow (28-30% navy, the top of the depth scale): the same disc at
                every score, standing off the rod instead of being drawn on it.
                The weakest case is near the centre, by design, where the disc is
                the slot's own teal and only the shadow, its overhang on white and
                the numeral beside it separate it from the rod.
                It does not grow on hover: the row's control is opening it, so
                fourteen thumbs rising under the pointer would promise a drag the
                rail does not have. */}
            <span
              className="rail-marker absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition-[left,background-color,border-color] duration-300 ease-out"
              style={{
                left: `${userPct}%`,
                backgroundColor: rail.reachHex,
                borderColor: rail.reachHex,
              }}
            />
            {hasCompare && gapStyle && (
              /* The comparison marker is filled with the gap's own colour, so the
                 diamond and the band joining the two markers are one reading.
                 Hollow navy was the older shape, on the argument that red here
                 must not mean "divergent"; that costs more than it pays now,
                 because a hollow diamond would be the one mark on the row in a
                 colour that means nothing. The shape is the series cue - circle
                 is you, diamond is the other tradition - and the fill is the
                 verdict. `.rail-marker` carries the edge in the worst case: a
                 significant gap (#c1121f) on a decisively-leaned red rod
                 (#e63946) is 1.49:1. */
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

        {/* The axis's sentence is a gloss on the pair above, so it sits last,
            under the rail, together with the score that measures along it -
            read against the rail, not against one of the poles. `meta` gives it
            the same size as the group heading that names the band, so the panel
            keeps one caption voice instead of inventing a third one for this
            line. The chevron is still the whole open cue: the word "Details" and
            its dotted underline were printed 14 times. */}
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
        <div className="px-3.5 pb-4 text-control leading-relaxed">
          {/* Both ends, in full, and now the only place they are defined: the
              one-line gloss under the leaning pole is gone, so these two
              sentences are what "Open for both definitions" promises. Not a box:
              the wrapper above is already the ground and the tint is already
              painted, so drawing a `rounded-card` panel with its own `bg-`
              inside one row was two grounds and three edges for one open state.
              The text simply continues at the row's own 14px edge, one padding
              step under the poles it defines. It takes `control`, the rung the
              poles take: at `body` the definitions were the largest type in a
              row, so opening one made its prose louder than the pair it
              explains. They still read as subordinate, by weight and by
              `ink-muted` against the poles' 600 and `ink`. */}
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

/**
 * The 14-axis theological fingerprint.
 *
 * Each row leads with its two poles at `control`, sentence case, and they are the
 * row's heaviest words. They push apart to the two
 * ends of the rail they label, so the first line of a row already describes the
 * span it measures rather than naming the topic. The axis's own sentence ("How
 * the Bible is read") is a gloss on that pair, so it becomes the row's caption -
 * `meta`, under the rail, beside the signed score. That leaves the panel with one
 * heading voice - the `.meta` caps line that names each group, and the four of
 * them are real `h3`s in the outline - and no competing 13px titles.
 *
 * A row is a cluster, and three things push the same way. The pair is its
 * heaviest line at both ends - `ink` at 600 on each pole, never one of them
 * muted - the caption is its smallest, and the lean is left to the instrument
 * between them: the bar grows from the centre toward the pole you sit nearest,
 * the dot sits there, and the signed score says how far. Weight no longer claims
 * which end you took. Muting the far pole to say it was the older shape, and it
 * made half of every pair read as a caption when the row is a choice between two
 * names; a midpoint row now needs no special case, because neither end is
 * quieter and neither is bolder. The two-to-five-word gloss that once hung
 * beneath the leaning pole ("genre and history matter") is still gone - it said
 * in shorthand what opening the row says in full, and it made a midpoint row a
 * line taller than its neighbours. Every gap inside a row is 4px or less.
 *
 * Rows are held apart by space and a falloff. 16px of padding above and below
 * each axis puts 32px between two of them, while the widest gap inside a row is
 * 4px (poles to rail, caption to verdict) and 2px from the rail to the caption
 * under it. The ratio is what groups a row, not the numbers: at 8px inside and
 * 25px between, the two breaks were the same size and a column read as one field
 * of even spacing. Space alone does not carry a list this long, so each row also
 * opens on a shadow: `.deck-row` lays a 6% navy falloff across the row's top edge
 * and closes the row with nothing at all, which is the row above passing over this
 * one rather than a line between them. It starts at the group heading's own rule,
 * so the rule reads as casting onto the first row.
 *
 * The falloff is the third answer to the same question, and the first that is an
 * edge. Each row used to close on a full-bleed 2px `.seam`, the heaviest line on
 * the card, and that line had needed three fixes just to be seen (`rule` at
 * 1.3:1 drew nothing at 1px, even `rule-strong` needed two, and a row's own
 * `border-b-2` stopped 14px short of the frame) - the tell that a 2px rule was
 * shouting to separate things that need only a whisper. Then `cerulean-50` bands:
 * quieter at 1.07:1, but a band is a *ground*, so it could not coexist with the
 * row's own hover and open tint. The two had to be composited rather than
 * stacked - a banded hover came out at #e5f1f0, 1.08:1 off the band where a white
 * row's hover was 1.13:1 - which is two states that must be kept in step in every
 * later change. `cerulean-100` was never an option: at 1.19:1 it starts to read as
 * a second kind of row, and it drops the aligned verdict to 4.40:1, under AA. The
 * falloff costs the same 1.11:1 as the band at its darkest pixel and spends
 * itself in 10px, so it has no far side: nothing is drawn over it, no state has to
 * replace it, and the alternating rhythm it enforced went with it.
 *
 * Keeping it clear of the type is what makes that true. A row's first line starts
 * 16px down and the falloff is spent by 10px, so the darkest ground any word sits
 * on is still the open tint - `ink-muted` 4.95:1 and the aligned verdict 4.63:1,
 * both AA. On the falloff edge, which only ever sits under the padding: `ink`
 * 11.1:1 and `ink-muted` 5.04:1, and the only graphic that comes near the edge
 * at all is the rail's own knob, filled and ringed in its step's colour - so its
 * weakest state is the slot's own teal, 1.37:1 on white, and `.rail-marker`'s
 * contact shadow is what keeps it standing off the falloff. It is a gradient
 * and not a `box-shadow` because of its shape, not because of the rasteriser: one
 * edge, no far side, belonging to the row and not to anything standing on it. A
 * shadow would need a box to cast it, and the row above would clip it. The rows
 * container keeps 8px of white below the last row and nothing above the first,
 * which is what keeps a tint off the card's rounded corners, and the card still
 * needs no `overflow-hidden`, so the full-bleed focus ring keeps painting outside
 * it. The card frame and the group heading keep a 1px `rule`, because a group is
 * named by its caps label and its axis count, never by line weight.
 *
 * The row is the pointer's too: hover and open paint `cerulean-100/70` across the
 * whole unit - the button and the definitions under it, because the tint sits on
 * the wrapper that holds both. That is the one tint that stays AA for the two
 * colours drawn on it (`ink-muted` 4.95:1, the aligned verdict 4.63:1), and open
 * is signalled by the rotated chevron and the opened sentences rather than by a
 * deeper fill, because a second tint would read as a different kind of row rather
 * than as the same one opened. It is also why the open definitions cannot be a
 * `rounded-card` box with its own `cerulean-50`, which was the older shape: that
 * drew a second ground inside a tinted one, so the header darkened and the text
 * below stayed on white - the one thing an opened row must not look like. The
 * rail track moved to `cerulean-200` in the pass that first added a band, so the
 * fill could not swallow it, and that colour is now both the slot and the first
 * step of the sweep the reach reveals - the fill starts at exactly the colour it
 * grows out of, so there is no seam at the centre line. The shade is positional
 * again: four steps across the half-track - `cerulean-200` near the middle,
 * `cerulean-400`, `cerulean-600`, `punch` at each pole - painted across the
 * half-track and not across the rod, so a point on the axis is the same colour on
 * all fourteen rows. The steps are the four strengths the expanded sentence names
 * (`LEAN_STEPS`), and the knob is filled and ringed with the step it stands in,
 * which is what licenses the shade to state magnitude at all: the fill can be
 * read on an 8px rod only because the same table prints it as a word, and the mark
 * repeats it where the eye already is. What must not come back is a continuum - a
 * stop that is a fraction of some bar would make fourteen tips claim fourteen
 * poles again, and a fade between two of these steps would be a fifth, unlabelled
 * magnitude nobody wrote down. The instrument is a 10px `.groove` slot
 * (`.rail-slot`, deepened) with an 8px recessed reach riding inside it and a
 * 16px knob standing on its end, both coloured from `railGeometry`, with
 * `.rail-marker`'s contact shadow doing the edge-work a disc of its own colour
 * cannot do for itself; track and knob both stop 8px short of the row so the knob
 * lands flush on the pole instead of hanging over the edge.
 *
 * Nothing collapses: the seven rows per column fit, and an accordion that
 * starts open just asks the reader to trust that it stays open. Two columns
 * only from lg, where the rails are still wide enough to read; the split comes
 * from `FINGERPRINT_COLUMNS` (seven axes either way) because unequal cards
 * paired in a grid row left blank bands under the shorter one.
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

  /**
   * What the comparison picker offers: every tradition the bundle holds, A-Z,
   * minus the historical ones when "active only" is on -- the same filter the
   * matches list applies, so the two never disagree about which rows exist.
   *
   * Sorted here rather than in the picker because the picker takes its rows in
   * the order they should be listed; 230 rows in bundle order would be a list
   * no one can scan.
   */
  const compareChoices = useMemo<DenominationChoice[]>(() => {
    const rows: DenominationChoice[] = [];
    allCoordinates.forEach((data, id) => {
      if (activeOnly && data.isActive === false) return;
      rows.push({ id, name: data.name });
    });
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }, [allCoordinates, activeOnly]);

  return (
    <div className="animate-fade-in">
      <div className="border-b border-rule pb-2">
        <Heading level={2} className="text-ink">Theological fingerprint</Heading>
        <p className="mt-0.5 text-body text-ink-soft">
          Your position on {FINGERPRINT_AXIS_COUNT} axes, grouped by area. Every rail is a
          spectrum, not a grade.
        </p>
        {/* The scale, stated once. Rows print a signed number with no unit, and
            this line is what replaced the fourteen "Details" cues. */}
        <p className="mt-1 text-meta text-ink-muted">
          <span className="num">-100</span> at the left pole, <span className="num">+100</span>{" "}
          at the right. Open any axis for both definitions.
        </p>
      </div>

      <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="w-full md:w-72">
          {/* The field is the way in. It used to be a `<select>` of 230 rows,
              which cannot be typed into and cannot say which row is
              highlighted; the control around it is `_DenominationPicker`. */}
          <DenominationPicker
            label="Compare against"
            placeholder="Search traditions…"
            clearLabel="Clear comparison"
            options={compareChoices}
            selected={
              compareDenom && compareDenomId !== null
                ? { id: compareDenomId, name: compareDenom.name }
                : null
            }
            onSelect={(choice) => onSetCompareDenomId(choice === null ? null : choice.id)}
            loading={allCoordinates.size === 0}
          />
        </div>

        {/* The key only exists when there is something to key. Both markers are
            already legible on their own when nothing is compared, so printing
            "You" beside an empty legend was a rule and two words of noise. The
            second entry names the *series* rather than repeating the pick: the
            name is printed in the picker's own answer line two inches away, and a
            key that reprinted it read as a duplicate row.
            The swatches are hollow outlines, and that is the honest shape now: a
            swatch's fill would have to be one colour, while the live markers take
            the step they land in and the gap's verdict - a filled key would pin a
            colour to a series and be wrong on most rows. So the key names the
            shape, the rail names the colour. */}
        {compareDenomId && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-rule pt-2 text-meta md:border-t-0 md:pt-0">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-cerulean-900" />
              <span className="text-ink-muted">You</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rotate-45 border-2 border-cerulean-900" />
              <span className="text-ink-muted">Comparison</span>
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

      {/* Two stacks, not a grid row. `FINGERPRINT_COLUMNS` splits the groups
          where the running axis count is closest to half, because the groups
          hold 4, 3, 5 and 2 axes and a grid row is as tall as its taller card -
          which is where the blank bands under Practice and Conviction came
          from. Each stack flows on its own, so opening a row grows nothing but
          its own column. Below lg the two stacks are the single column this
          always was, in the same order. */}
      <div className="mt-3 flex flex-col gap-2 md:gap-3 lg:flex-row lg:items-start">
        {FINGERPRINT_COLUMNS.map((column) => (
          <div key={column[0].key} className="flex min-w-0 flex-1 flex-col gap-2 md:gap-3">
            {column.map(({ key: catKey, data: catData, index: catIndex }) => {
              const headerId = `fingerprint-header-${catKey}`;

              return (
                <section key={catKey} aria-labelledby={headerId} className="card shadow-plate">
                  {/* A label, not a title: the shared `.meta` caps line is what the
                      other results surfaces use for a group name, and at 11px it
                      cannot be mistaken for the 13px pole names beneath it, which
                      are the heaviest 13px line in the group - the opened
                      definitions take the same rung, a weight and a colour down.
                      The axis count answers
                      "how many are in here" without a tap. */}
                  <Heading
                    level={3}
                    size="label"
                    id={headerId}
                    className="flex items-baseline justify-between gap-3 border-b border-rule px-3.5 py-2.5"
                  >
                    <span>{catData.label}</span>
                    <span className="num">{catData.axes.length} axes</span>
                  </Heading>

                  {/* No horizontal padding here: each row carries its own, so the
                      row's tint and its deck edge can reach the card's frame. The
                      heading above keeps `px-3.5`, and the rows reproduce it, so
                      the group label and the pole names still share a left edge.
                      No vertical slack above the first row, either - the falloff
                      has to start at the heading's own rule, where it reads as
                      that rule casting onto the first row. The `pb-2` foot stays,
                      and it stays white, which is what keeps the last row's tint
                      and edge off the card's rounded corners without an
                      `overflow-hidden` that would clip the rows' focus rings. */}
                  <div className="pb-2">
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
        ))}
      </div>
    </div>
  );
}

