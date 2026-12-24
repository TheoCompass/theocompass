export type MessageTree = { [key: string]: MessageTree | string };
export function mergeMessages(fallback: MessageTree, overrides: MessageTree): MessageTree {
  const merged: MessageTree = { ...fallback };
  for (const [key, value] of Object.entries(overrides)) {
    const base = merged[key];
    const bothBranches =
      value !== null &&
      typeof value === 'object' &&
      base !== null &&
      typeof base === 'object';
    if (bothBranches) {
      merged[key] = mergeMessages(base, value);
    } else if (typeof value === 'string' && value.trim() !== '') {
      merged[key] = value;
    }
  }
  return merged;
}
