export function fail(row, column, rule, message) {
  return { row, column, rule, message };
}
export function preview(value, limit = 80) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return JSON.stringify(text.length > limit ? `${text.slice(0, limit)}...` : text);
}
export function didYouMean(value, allowed) {
  const lower = String(value ?? '').toLowerCase();
  let best = null;
  for (const label of allowed) {
    const target = label.toLowerCase();
    const score =
      target === lower
        ? 0
        : lower.length >= 4 && (target.startsWith(lower) || lower.startsWith(target))
          ? 1
          : editDistance(lower, target) <= 2
            ? 2
            : Infinity;
    if (score < (best?.score ?? Infinity)) best = { label, score };
  }
  return best === null ? '' : ` Did you mean ${JSON.stringify(best.label)}?`;
}
export function editDistance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        previous[column] + 1,
        current[column - 1] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length];
}
