export function toleranceImportance(tolerance) {
  const tVal = Number(tolerance);
  if (!Number.isFinite(tVal)) return 1.75;
  return 0.5 + ((4 - tVal) * 2.5) / 4;
}
export function certaintyImportance(certainty) {
  const cVal = Number(certainty);
  if (!Number.isFinite(cVal)) return 1;
  return 1 + cVal / 3;
}
export const AXIS_FALLBACK = 50;
const SCALE = 1000;
function round3(value) {
  return Math.round(value * SCALE) / SCALE;
}
function result(weightedSum, totalWeight, count, scale) {
  const mean = totalWeight > 0 ? (weightedSum / totalWeight) * scale : AXIS_FALLBACK;
  return { score: round3(mean), mean, weightedSum, totalWeight, count };
}
export function certaintyScore(samples) {
  let weightedSum = 0;
  let totalWeight = 0;
  let count = 0;
  for (const sample of samples ?? []) {
    if (!sample || sample.isSilence) continue;
    const cVal = Number(sample.certainty);
    const tVal = Number(sample.tolerance);
    if (!Number.isFinite(cVal) || !Number.isFinite(tVal)) continue;
    const severityMultiplier = 1 + Math.pow(Math.abs(cVal - 1.5), 1.5);
    const wVal = (1 + tVal) * severityMultiplier;
    if (!Number.isFinite(wVal) || wVal <= 0) continue;
    weightedSum += cVal * wVal;
    totalWeight += wVal;
    count += 1;
  }
  return result(weightedSum, totalWeight, count, 100 / 3);
}
export function toleranceScore(samples) {
  let weightedSum = 0;
  let totalWeight = 0;
  let count = 0;
  for (const sample of samples ?? []) {
    if (!sample || sample.isSilence) continue;
    const cVal = Number(sample.certainty);
    const tVal = Number(sample.tolerance);
    if (!Number.isFinite(cVal) || !Number.isFinite(tVal)) continue;
    const severityMultiplier = 1 + Math.pow(Math.abs(tVal - 2), 1.5);
    const wVal = (1 + cVal) * severityMultiplier;
    if (!Number.isFinite(wVal) || wVal <= 0) continue;
    weightedSum += tVal * wVal;
    totalWeight += wVal;
    count += 1;
  }
  return result(weightedSum, totalWeight, count, 25);
}
