import { tierWeight } from "../_constants";
export function TierNumeral({
  tolerance,
}: {
  tolerance: number;
}) {
  const { numeral } = tierWeight(tolerance);
  return (
    <span
      className={`num flex h-4 shrink-0 items-center rounded-card border px-1.5 font-semibold leading-none ${numeral}`}
    >
      {tolerance + 1}/5
    </span>
  );
}
