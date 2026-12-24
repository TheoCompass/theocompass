const TIER_WEIGHT_STRONG = {
  rail: "border-l-4 border-l-ink",
  numeral: "border-ink bg-ink text-meta text-paper",
};
const TIER_WEIGHT_NEUTRAL = {
  rail: "border-l-2 border-l-ink-soft",
  numeral: "border-ink bg-ink text-micro text-paper",
};
const TIER_WEIGHT_QUIET = {
  rail: "",
  numeral: "border-rule-strong bg-transparent text-micro text-ink",
};
export type TierWeight = typeof TIER_WEIGHT_STRONG;
const TIER_WEIGHT: Record<number, TierWeight> = {
  0: TIER_WEIGHT_STRONG,
  1: TIER_WEIGHT_STRONG,
  2: TIER_WEIGHT_NEUTRAL,
  3: TIER_WEIGHT_QUIET,
  4: TIER_WEIGHT_QUIET,
};
export function tierWeight(tolerance: number | undefined): TierWeight {
  return (tolerance !== undefined && TIER_WEIGHT[tolerance]) || TIER_WEIGHT_NEUTRAL;
}
const TIER_PLATE: Record<number, string> = {
  0: "bg-plate-1",
  1: "bg-plate-2",
  2: "bg-plate-3",
  3: "bg-plate-4",
  4: "bg-plate-5",
};
export function tierPlate(tolerance: number | undefined): string {
  return (tolerance !== undefined && TIER_PLATE[tolerance]) || "bg-plate-5";
}
