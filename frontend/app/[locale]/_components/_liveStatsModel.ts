import { TIER_STEPS } from "../../../lib/palette";
export const EARLY_RUNS = 200;
export function share(part: number, total: number): string {
  if (total <= 0) return "—";
  const pct = (part / total) * 100;
  if (pct > 0 && pct < 1) return "<1%";
  return `${Math.round(pct)}%`;
}
export function shortDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
export type TierCount = { label: string; range: string; hex: string; count: number };
export function tierCountsFrom(histogram: number[]): TierCount[] {
  const counts = TIER_STEPS.map(() => 0);
  histogram.forEach((count, bucket) => {
    const lowerBound = bucket * 5;
    const index = TIER_STEPS.findIndex((step) => lowerBound >= step.min);
    if (index >= 0) counts[index] += count;
  });
  return TIER_STEPS.map((step, index) => ({
    label: step.label,
    range: step.range,
    hex: step.hex,
    count: counts[index],
  }));
}
