export type FeedbackVocabulary = {
  families: Map<string, string>;
  denominations: Map<string, string>;
};
export const PROFILES_KEY = "denomination_profiles";
function emptyVocabulary(): FeedbackVocabulary {
  return { families: new Map(), denominations: new Map() };
}
export function vocabularyFrom(profiles: unknown): FeedbackVocabulary {
  const vocabulary = emptyVocabulary();
  const source = (profiles ?? {}) as { families?: unknown; denominations?: unknown };
  if (source.families && typeof source.families === "object") {
    for (const key of Object.keys(source.families as Record<string, unknown>)) {
      const name = key.trim();
      if (name) vocabulary.families.set(name.toLowerCase(), name);
    }
  }
  if (source.denominations && typeof source.denominations === "object") {
    for (const entry of Object.values(source.denominations as Record<string, unknown>)) {
      const meta = (entry as { denomination?: unknown } | null)?.denomination as
        | { name?: unknown; denominationname?: unknown }
        | null
        | undefined;
      const raw = typeof meta?.name === "string" && meta.name ? meta.name : meta?.denominationname;
      if (typeof raw !== "string") continue;
      const name = raw.trim();
      if (!name) continue;
      vocabulary.denominations.set(name.toLowerCase(), name);
    }
  }
  return vocabulary;
}
function lookup(names: Map<string, string>, value: unknown): string | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase();
  return key ? names.get(key) ?? null : null;
}
export function lookupFamily(vocabulary: FeedbackVocabulary | null, value: unknown): string | null {
  return vocabulary ? lookup(vocabulary.families, value) : null;
}
export function lookupDenomination(
  vocabulary: FeedbackVocabulary | null,
  value: unknown
): string | null {
  return vocabulary ? lookup(vocabulary.denominations, value) : null;
}
let cached: FeedbackVocabulary | null = null;
let inFlight: Promise<FeedbackVocabulary | null> | null = null;
export function loadVocabulary(env: {
  THEOCOMPASS_CACHE?: KVNamespace;
}): Promise<FeedbackVocabulary | null> {
  if (cached) return Promise.resolve(cached);
  const kv = env.THEOCOMPASS_CACHE;
  if (!kv) return Promise.resolve(null);
  if (!inFlight) {
    inFlight = kv
      .get(PROFILES_KEY, "json")
      .then((profiles) => (profiles ? vocabularyFrom(profiles) : null))
      .catch(() => null)
      .then((vocabulary) => {
        inFlight = null;
        if (vocabulary) cached = vocabulary;
        return vocabulary;
      });
  }
  return inFlight;
}
export function resetVocabularyCache(): void {
  cached = null;
  inFlight = null;
}
