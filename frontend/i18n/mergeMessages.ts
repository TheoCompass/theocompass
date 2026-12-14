/**
 * English is the fallback for every untranslated key. `next-intl` throws on a
 * missing message, so the request config deep-merges the locale catalog over
 * the English one before anything renders: a half-finished translation shows
 * English for the rest of the screen instead of an error.
 */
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
