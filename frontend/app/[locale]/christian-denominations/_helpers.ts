import { AXIS_LABELS } from './_constants';
import { CERULEAN, PUNCH, TIER_STEPS } from '../../../lib/palette';
import type { DenominationMatch, RankedFamily } from './_types';
export type QuizMode = "quick" | "standard" | "deep";
export function modeLabel(mode: QuizMode | null | undefined): string {
  if (mode === "quick") return "Quick Mode";
  if (mode === "standard") return "Standard Mode";
  if (mode === "deep") return "Deep Dive";
  return "Unknown Mode";
}
export function foldName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
export function axisPosition(score: number, invert?: boolean): {
  pct: number;
  signed: number;
} {
  const pct = invert ? score : 100 - score;
  const signed = Math.round((pct - 50) * 2) || 0;
  return { pct, signed };
}
export const LEAN_STEPS = [
  { word: "slightly", max: 6, hex: CERULEAN[200] },
  { word: "moderately", max: 22, hex: CERULEAN[400] },
  { word: "strongly", max: 38, hex: CERULEAN[600] },
  { word: "decisively", max: 50, hex: PUNCH[500] },
] as const;
export type LeanStep = (typeof LEAN_STEPS)[number];
export type LeanAdverb = LeanStep["word"];
export function leanStep(distance: number): LeanStep {
  return LEAN_STEPS.find((step) => distance <= step.max) ?? LEAN_STEPS[LEAN_STEPS.length - 1];
}
export const RAIL_HALF_TRACK = 50;
export const RAIL_SWEEP = [
  { at: 0, hex: LEAN_STEPS[0].hex },
  { at: 30, hex: LEAN_STEPS[1].hex },
  { at: 65, hex: LEAN_STEPS[2].hex },
  { at: 100, hex: LEAN_STEPS[3].hex },
] as const;
function mixHex(from: string, to: string, t: number): string {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const a = channels(from);
  const b = channels(to);
  return `#${a
    .map((channel, i) => Math.round(channel + (b[i] - channel) * t).toString(16).padStart(2, "0"))
    .join("")}`;
}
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
export function railGeometry(pct: number): {
  left: number;
  width: number;
  flip: boolean;
  sweep: number;
  step: LeanStep;
  reachHex: string;
} {
  const left = Math.min(pct, 50);
  const width = Math.abs(pct - 50);
  return {
    left,
    width,
    flip: pct < 50,
    sweep: width > 0 ? (RAIL_HALF_TRACK / width) * 100 : 100,
    step: leanStep(width),
    reachHex: railSweepColor(width),
  };
}
export function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}
export function getLeanAdverb(score: number): LeanAdverb {
  return leanStep(Math.abs(score - 50)).word;
}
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
const TIER_STYLES = [
  { badge: "Near Perfect Match",  bg: "bg-tier-1-soft",  barColor: "bg-tier-1",    borderColor: "border-tier-1/40",    textColor: "text-tier-1" },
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
export function formatMatchScore(score: number): string {
  return (Math.round(score * 10) / 10).toFixed(1);
}
export function formatMembers(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "";
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1).replace(/\.0$/, "") + "B";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return Math.round(n / 1_000) + "K";
  return String(n);
}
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
export type { CoordinateBounds, RankedFamily } from './_types';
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
export function filterDenomsByActive(
  results: DenominationMatch[],
  allCoordinates: CoordsMap
): DenominationMatch[] {
  return results.filter((d) => isActiveDenom(d, allCoordinates));
}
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
