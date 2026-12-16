import { AXIS_LABELS } from './_constants';
import { CERULEAN, PUNCH, TIER_STEPS } from '../../../lib/palette';
import type { DenominationMatch, RankedFamily } from './_types';

// --- REPORT LABELS ---
export type QuizMode = "quick" | "standard" | "deep";

/**
 * The name of a quiz length.
 *
 * This ternary was rebuilt in all three export cards, so a copy change meant
 * editing three files and remembering the third one.
 */
export function modeLabel(mode: QuizMode | null | undefined): string {
  if (mode === "quick") return "Quick Mode";
  if (mode === "standard") return "Standard Mode";
  if (mode === "deep") return "Deep Dive";
  return "Unknown Mode";
}

// --- NAME MATCHING ---
/**
 * Case- and accent-insensitive, so "zwingli" finds "Zwinglian" and "presb"
 * finds "Presbyterian". Punctuation is left alone: a name's "&" is still an "&".
 *
 * Lives here because both type-to-choose controls fold on it -- the feedback
 * card's picker and the fingerprint's comparison picker. Two foldings would be
 * two answers to "does 'baptist' find 'Baptist'", and the reader would meet one
 * of them in a box that says no such row exists.
 */
export function foldName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// --- MOTION ---
/**
 * True when the reader has asked for reduced motion.
 *
 * The CSS guard in globals.css neutralises keyframes and transitions, but it
 * cannot stop a requestAnimationFrame loop. Anything that counts or eases in
 * JS has to ask this itself and paint its end state instead.
 */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

// --- CONVICTION LEVEL HELPER ---
// Conviction is a four-step weight ramp (neutral → extreme) taken from the
// palette: frosted → cerulean → cerulean-600 → navy. It drives both the dot on
// each fingerprint axis and the width of the diverging bar.
// --- AXIS POSITION (one mapping for the dot and the number) ---
// `pct` is where the dot sits, measured from the LEFT edge. `signed` is what the
// reader sees: -100 at the left pole, 0 at neutral, +100 at the right pole, the
// same for every axis including the `invert` ones.
//
// The printed numeral used to be the raw score, which is a coordinate in the
// OPPOSITE frame: on the 13 normal axes a high raw value renders on the left, so
// a dot hugging the left pole was labelled 80 while a dot hugging the right pole
// (certainty, raw 80) carried the same 80. Same number, opposite ends. Signing
// the value removes the ambiguity without moving a single stored number.
//
// The strength word stays on the RAW score: getLeanAdverb buckets on distance
// from 50, which is already pole-agnostic.
export function axisPosition(score: number, invert?: boolean): {
  /** Dot position, 0 (left pole) to 100 (right pole). */
  pct: number;
  /** Printed position, -100 (left pole) to +100 (right pole). */
  signed: number;
} {
  const pct = invert ? score : 100 - score;
  // `|| 0` turns the -0 that Math.round produces just left of centre into 0.
  const signed = Math.round((pct - 50) * 2) || 0;
  return { pct, signed };
}

// --- THE LEAN'S FOUR STEPS (one word, one place on the ramp) -----------------
// A lean comes in four strengths and they have always had names. What is new is
// that the name and the colour are one table: the word the opened sentence says
// and the shade the rail is painted at that point were read together, so a row
// could never say "strongly" and be filled pale.
//
// `max` is the distance from the midpoint in points of the half-track - 0 at 50,
// 50 at a pole - which is the same quantity the old 88/72/56 cuts expressed the
// long way round on the raw score. A cut is where one word becomes the next, and
// it is not a stop of the sweep: the reach fades through the four stops in
// `RAIL_SWEEP` below, so a word can span two of them (`moderately` starts in the
// teal and finishes in the first blue) and no boundary in the colour is a
// boundary in the language.
//
// The steps differ in HUE and not only in weight: the reach is 8px tall, four
// shades of one blue cannot be resolved on it, and the reader asked for the ramp
// the words already describe. Red is the pole and nothing else, the way it is the
// 90+ step of the tier ramp: it takes a decision to reach it.
export const LEAN_STEPS = [
  { word: "slightly", max: 6, hex: CERULEAN[200] },
  { word: "moderately", max: 22, hex: CERULEAN[400] },
  { word: "strongly", max: 38, hex: CERULEAN[600] },
  { word: "decisively", max: 50, hex: PUNCH[500] },
] as const;

export type LeanStep = (typeof LEAN_STEPS)[number];
export type LeanAdverb = LeanStep["word"];

/** The step a distance from the midpoint falls in, clamped to the pole. */
export function leanStep(distance: number): LeanStep {
  return LEAN_STEPS.find((step) => distance <= step.max) ?? LEAN_STEPS[LEAN_STEPS.length - 1];
}

// --- RAIL GEOMETRY (the reach and the knob) ----------------------------------
// Both surfaces that draw a fingerprint rail - the live panel and the export card
// - take their geometry and the colour the knob is filled with from here, so the
// saved PNG cannot drift from the screen by a pixel or a hue.
//
// The rod grows from the centre line toward the pole you lean to, and what it
// reveals is the axis's own sweep: `cerulean-200` (the slot itself) at the centre,
// `cerulean-400` at 30% of the half-track, `cerulean-600` at 65%, and `punch` at
// the pole, blended between those stops rather than cut into bands. The sweep is
// painted across the half-track rather than across the rod, so a point on the
// axis is the same colour on every row - which is what lets the knob take the
// colour of its own coordinate and mean the same thing on all fourteen rows.

/** Half the track, in percent of the track. The sweep spans exactly this much. */
export const RAIL_HALF_TRACK = 50;

/**
 * The sweep's four stops: where on the half-track the colour sits (percent of the
 * half-track, the same numbers `globals.css` writes on `.rail-reach`) and which
 * colour. The colours are `LEAN_STEPS`' own entries, in the order the words
 * climb, so the four hexes exist once in this file and the CSS names the palette
 * variables for them.
 */
export const RAIL_SWEEP = [
  { at: 0, hex: LEAN_STEPS[0].hex },
  { at: 30, hex: LEAN_STEPS[1].hex },
  { at: 65, hex: LEAN_STEPS[2].hex },
  { at: 100, hex: LEAN_STEPS[3].hex },
] as const;

/** A straight per-channel mix, which is the arithmetic a CSS gradient does. */
function mixHex(from: string, to: string, t: number): string {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const a = channels(from);
  const b = channels(to);
  return `#${a
    .map((channel, i) => Math.round(channel + (b[i] - channel) * t).toString(16).padStart(2, "0"))
    .join("")}`;
}

/**
 * The sweep's colour `distance` points from the centre line (0 at the midpoint, 50
 * at a pole), mixed exactly as the browser mixes the gradient between the two
 * stops the distance falls between.
 *
 * The knob does not take the nearest step's hex: on a fade that would put a
 * `cerulean-400` disc on a band that is already half way to `cerulean-600`, which
 * is the one thing the marker is for. Mixing here instead keeps "the disc is the
 * colour of the ground it stands on" true at every score, and it is computed in
 * TS rather than read off the element because the export card paints its own
 * chrome and has no gradient to read.
 */
export function railSweepColor(distance: number): string {
  const at = Math.min(Math.max(distance, 0), RAIL_HALF_TRACK) * (100 / RAIL_HALF_TRACK);
  for (let i = 1; i < RAIL_SWEEP.length; i += 1) {
    const from = RAIL_SWEEP[i - 1];
    const to = RAIL_SWEEP[i];
    if (at <= to.at) {
      const t = to.at === from.at ? 0 : (at - from.at) / (to.at - from.at);
      return mixHex(from.hex, to.hex, t);
    }
  }
  return RAIL_SWEEP[RAIL_SWEEP.length - 1].hex;
}

/**
 * The reach and the knob for one axis, from the rail position `pct` that
 * `axisPosition` returns: 0 at the left pole, 100 at the right, 50 neutral.
 *
 * `left`/`width` are percentages of the inset track and are the only part that
 * animates. `flip` is the `data-flip` attribute, and it follows `pct` rather than
 * the copy's `isLeft`, which also carries the "no lean at the midpoint" rule this
 * geometry does not have. `sweep` is how much wider than the rod the gradient has
 * to be, in percent of the rod: the half-track over the rod, so the pole's red
 * lands on the pole however short the reach is. `step` is the band the rod's far
 * end lands in and `reachHex` is the sweep's colour there - the knob's fill - so
 * the mark, its ground and the sentence's word are three readings of one number.
 */
export function railGeometry(pct: number): {
  /** Left edge of the rod, in percent of the inset track. */
  left: number;
  /** Length of the rod, in percent of the inset track - the score itself. */
  width: number;
  /** True when the rod grows leftward from the centre line. */
  flip: boolean;
  /** Width of the sweep, in percent of the rod: the whole half-track. */
  sweep: number;
  /** The word for the rod's length: the lean's strength. */
  step: LeanStep;
  /** The sweep's colour at the rod's tip: the knob's fill and ring. */
  reachHex: string;
} {
  const left = Math.min(pct, 50);
  const width = Math.abs(pct - 50);
  return {
    left,
    width,
    flip: pct < 50,
    // A neutral row paints nothing, and 100% is what an unsized box would take
    // anyway; the other option would be dividing by a zero width.
    sweep: width > 0 ? (RAIL_HALF_TRACK / width) * 100 : 100,
    step: leanStep(width),
    reachHex: railSweepColor(width),
  };
}

/** `+64` / `-32` / `0` - a bare 0 must not read as "no data". */

export function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

/**
 * How hard a lean reads, as the one word the expanded sentence and the row's
 * `aria-label` need.
 *
 * `score` is the rail position, 0-100 with 50 the midpoint - not the signed
 * number the row prints, which counts from the middle in both directions.
 *
 * The word and the rail's colour are one table now (`LEAN_STEPS`). They used to
 * be independent: this bucketed on 88/72/56 while the reach painted an unrelated
 * continuum, so a row could be filled mid-blue and called "slightly", and the two
 * answers to "how hard is this lean" were written in two files.
 *
 * Bands are a little wider than the first version's (90/75/60 -> 88/72/56 on the
 * high side). The old cut-offs meant almost every axis came back "moderate" or
 * "neutral", so the top of the ladder was never spoken at all.
 */
export function getLeanAdverb(score: number): LeanAdverb {
  return leanStep(Math.abs(score - 50)).word;
}

// --- GAP STYLE HELPER (for comparing user vs denomination positions) ---
// Divergence is the ONLY warm signal on the page: cool = aligned, warm = apart.
// Returns a hex as well as a label: the gap is drawn as a band on the axis rail
// and as a cell in the summary strip, and neither of those can take a class.
// Measured on paper: 4.90 / 5.97 / 5.55 / 5.82 / 7.44 / 10.45:1 - all AA.
export type GapTone = "aligned" | "moderate" | "divergent";

export function getGapStyle(gap: number): {
  label: string;
  hex: string;
  tone: GapTone;
} {
  if (gap <= 5) {
    return { label: "Nearly Identical", hex: "#1f7a5f", tone: "aligned" };
  }
  if (gap <= 15) {
    return { label: "Well Aligned", hex: "#37647f", tone: "aligned" };
  }
  if (gap <= 30) {
    return { label: "Moderate Gap", hex: "#8a5a00", tone: "moderate" };
  }
  if (gap <= 50) {
    return { label: "Significant Divergence", hex: "#c1121f", tone: "divergent" };
  }
  if (gap <= 75) {
    return { label: "Strongly Opposed", hex: "#a30f1b", tone: "divergent" };
  }
  return { label: "Polar Opposites", hex: "#7a0a14", tone: "divergent" };
}

// --- GAP LEGEND HELPER (3-category simplified for visual legend) ---
export function getGapLegend(gap: number): { label: string; dotColor: string } {
  if (gap <= 15) return { label: "Aligned", dotColor: "bg-accent" };
  if (gap <= 50) return { label: "Diverging", dotColor: "bg-blue-300" };
  return { label: "Opposed", dotColor: "bg-warm" };
}


// Compute which axes are most extreme (closest to 0 or 100)
// Meta-axes (tolerance/certainty) are excluded: they sit near an extreme for
// almost everyone, so they would crowd out genuinely distinctive traits.
export function getDistinctiveAxes(userCoords: Record<string, number>, count: number = 3): string[] {
  return Object.entries(userCoords)
    .filter(([key]) => AXIS_LABELS[key] !== undefined && !AXIS_LABELS[key].meta)
    .sort((a, b) => {
      const extremityA = Math.abs(a[1] - 50);
      const extremityB = Math.abs(b[1] - 50);
      return extremityB - extremityA;
    })
    .slice(0, count)
    .map(([key]) => key);
}

// Helper: extract 2-3 defining trait pole labels for a denomination
export function getTraitTags(
  dimCoords: Record<string, number> | undefined,
  userCoords?: Record<string, number>,
  count: number = 2
): { label: string; color: string }[] {
  if (!dimCoords || Object.keys(dimCoords).length === 0) return [];
  const axes = Object.entries(dimCoords)
    .filter(([key]) => AXIS_LABELS[key] && !AXIS_LABELS[key].meta)
    .sort((a, b) => {
      const extremityA = Math.abs(a[1] - 50);
      const extremityB = Math.abs(b[1] - 50);
      return extremityB - extremityA;
    })
    .slice(0, count);

  return axes.map(([key, score]) => {
    const labels = AXIS_LABELS[key];
    const pole = score > 50 ? labels.left : labels.right;
    const aligned = userCoords && userCoords[key] !== undefined
      ? Math.abs(score - userCoords[key]) <= 15
      : false;
    return {
      label: pole,
      color: aligned
        ? "bg-sage-soft text-sage border-sage/30"
        : "bg-paper text-ink-muted border-rule",
    };
  });
}

// Tier styling helper - 5 tiers from 0-100, one per HUE (red / green / blue /
// violet / slate) so the legend swatch and the row bar are recognisably the
// same thing. Punch stays the 90+ step only: red must mean "this is the one",
// not "this is a match". Hexes come from lib/palette.ts (single source).
const TIER_STYLES = [
  { badge: "Near Perfect Match",  bg: "bg-sage-soft",    barColor: "bg-tier-1",    borderColor: "border-tier-1/40",    textColor: "text-sage" },
  { badge: "Strong Affinity",     bg: "bg-tier-2/10",    barColor: "bg-tier-2",    borderColor: "border-tier-2/40",    textColor: "text-tier-2" },
  { badge: "Significant Overlap", bg: "bg-cerulean-50",  barColor: "bg-tier-3",    borderColor: "border-tier-3/40",    textColor: "text-cerulean-800" },
  { badge: "Moderate Resonance",  bg: "bg-tier-4/10",    barColor: "bg-tier-4",    borderColor: "border-tier-4/40",    textColor: "text-tier-4" },
  { badge: "Light Alignment",     bg: "bg-muted-soft",   barColor: "bg-tier-5",    borderColor: "border-tier-5/30",    textColor: "text-ink-muted" },
] as const;

function tierIndex(percentage: number): number {
  if (percentage >= 90) return 0;
  if (percentage >= 75) return 1;
  if (percentage >= 60) return 2;
  if (percentage >= 40) return 3;
  return 4;
}

export function getTierStyle(percentage: number): {
  badge: string;
  bg: string;
  barColor: string;
  barGradient?: string;
  borderColor: string;
  textColor: string;
  hex: string;
} {
  const index = tierIndex(percentage);
  return { ...TIER_STYLES[index], hex: TIER_STEPS[index].hex };
}


// --- ALIGNMENT SUMMARY (one line instead of the whole fingerprint) ---
// The results card states the outcome, not the data: "Aligned on 11 of 14 axes
// · largest gap: Progressive ↔ Orthodox". The 14-axis view has its own tab.
const ALIGNED_THRESHOLD = 20;

export function getAlignmentSummary(
  dimCoords: Record<string, number> | undefined,
  userCoords: Record<string, number>
): {
  aligned: number;
  total: number;
  widestAxis: string | null;
  widestGap: number;
  widestLeft: string | null;
  widestRight: string | null;
} {
  const empty = {
    aligned: 0,
    total: 0,
    widestAxis: null,
    widestGap: 0,
    widestLeft: null,
    widestRight: null,
  };
  if (!dimCoords) return empty;

  const axes = Object.entries(dimCoords).filter(
    ([key, value]) =>
      AXIS_LABELS[key] &&
      !AXIS_LABELS[key].meta &&
      typeof value === "number" &&
      typeof userCoords[key] === "number"
  );
  if (axes.length === 0) return empty;

  let aligned = 0;
  let widestGap = -1;
  let widestAxis: string | null = null;

  for (const [key, value] of axes) {
    const gap = Math.abs(value - userCoords[key]);
    if (gap <= ALIGNED_THRESHOLD) aligned += 1;
    if (gap > widestGap) {
      widestGap = gap;
      widestAxis = key;
    }
  }

  const labels = widestAxis ? AXIS_LABELS[widestAxis] : undefined;

  return {
    aligned,
    total: axes.length,
    widestAxis: widestGap > ALIGNED_THRESHOLD ? widestAxis : null,
    widestGap,
    widestLeft: labels?.left ?? null,
    widestRight: labels?.right ?? null,
  };
}



// --- MATCH SCORE DISPLAY ---
/**
 * One-decimal match percentage for every surface: the sticky band, the score
 * arc and the ranked rows must read the same figure. These used to round
 * differently (100% in the arc beside 99.6% in the band), which looked like a
 * contradiction on the one number the results page exists to report.
 */
export function formatMatchScore(score: number): string {
  return (Math.round(score * 10) / 10).toFixed(1);
}

// --- MEMBERSHIP FORMAT HELPER (est_members_global) ---
export function formatMembers(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "";
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1).replace(/\.0$/, "") + "B";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return Math.round(n / 1_000) + "K";
  return String(n);
}

// --- ACTIVE-ONLY FILTER HELPERS (shared by the results list and the export image) ---
export type CoordsMap = Map<
  string,
  {
    name: string;
    family: string;
    dimCoords: Record<string, number>;
    isActive?: boolean;
    estMembers?: number | null;
  }
>;

/** The family-match shape moved to `lib/api-types.ts`; re-exported here for the feature's imports. */
export type { CoordinateBounds, RankedFamily } from './_types';

// Treat an unknown active-state as active so we never hide a tradition by accident.
export function isActiveDenom(
  denom: DenominationMatch | null | undefined,
  allCoordinates: CoordsMap
): boolean {
  if (denom?.isActive !== undefined && denom?.isActive !== null) {
    return denom.isActive !== false;
  }
  const coord = denom?.id ? allCoordinates.get(denom.id) : undefined;
  return coord?.isActive !== false;
}

// Filter a ranked denomination list to active traditions (order preserved).
export function filterDenomsByActive(
  results: DenominationMatch[],
  allCoordinates: CoordsMap
): DenominationMatch[] {
  return results.filter((d) => isActiveDenom(d, allCoordinates));
}

// Filter families: keep only active members, drop families with no active members,
// recompute each family percentage from its surviving members, and re-sort.
export function filterFamiliesByActive(
  familyMatches: RankedFamily[],
  allCoordinates: CoordsMap
): RankedFamily[] {
  const kept: RankedFamily[] = [];
  familyMatches.forEach((fam) => {
      const members = (fam.allDenominations ?? []).filter((d) =>
        isActiveDenom(d, allCoordinates)
      );
      if (members.length === 0) return;
      const avg =
        members.reduce((sum, d) => sum + (d.matchPercentage ?? 0), 0) /
        members.length;
      kept.push({
        ...fam,
        allDenominations: members,
        topDenomination: members[0],
        matchPercentage: Number(avg.toFixed(2)),
      });
    });
  return kept.sort((a, b) => b.matchPercentage - a.matchPercentage);
}
