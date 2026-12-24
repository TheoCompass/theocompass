import type { FeedbackStance } from "../../../../../lib/api";
export const CONTACT_EMAIL = "theocompass.project@gmail.com";
export const NOTE_MAX = 500;
export const PICKER_BOX_CLASS =
  "mt-1.5 max-w-[28rem] overflow-hidden well focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-cerulean-600";
export const STORAGE_KEY = "theocompass.quizFeedback";
export const RATING_LABELS = ["Not for me", "Needs work", "It was fine", "Really good", "Loved it"];
export const STANCE_OPTIONS: Array<{ value: FeedbackStance; label: string; hint: string }> = [
  { value: "fit", label: "That's about where I am", hint: "It describes me" },
  {
    value: "close",
    label: "Close, but not quite",
    hint: "Right tradition, wrong denomination",
  },
  { value: "off", label: "Not close", hint: "Missed where I actually am" },
  { value: "exploring", label: "I'm exploring", hint: "No church to compare with" },
];
export const STANCE_TEXT: Record<FeedbackStance, string> = {
  fit: "about where I am",
  close: "close, but not quite",
  off: "not close",
  exploring: "exploring, with no church to compare against",
};
export type FeedbackFamily = {
  family: string;
};
export type FeedbackTopMatch = {
  kind: "denomination" | "family";
  id: string | null;
  name: string;
};
export type PickerOption = {
  id: string;
  name: string;
  pos: number;
  family?: string;
};
export type PickerAnswer = { kind: "pick"; id: string; name: string } | { kind: "none" };
export type FamilyPlace = { name: string; pos: number };
export const COVERAGE_ID = "__coverage__";
export const CHURCH_COVERAGE = "None of these are close";
export function stanceText(fitStance: FeedbackStance | null): string {
  return fitStance === null ? "skipped" : STANCE_TEXT[fitStance];
}
export function familyText(familyRank: number | null, familyCount: number): string {
  if (familyRank === null) return "skipped";
  if (familyRank === 0) return "not one of the traditions on the list";
  return `#${familyRank} of the ${familyCount} traditions on the list, read from the denomination I picked`;
}
export function familyFor(
  churchAnswer: PickerAnswer | null,
  church: PickerOption | null,
  familyPlaces: FamilyPlace[]
): { rank: number | null; name: string | null } {
  if (churchAnswer?.kind !== "pick") return { rank: null, name: null };
  const family = church?.family
    ? familyPlaces.find((place) => place.name === church.family) ?? null
    : null;
  return family === null
    ? { rank: null, name: null }
    : { rank: family.pos, name: family.name };
}
export function churchText(matchRankPos: number | null): string {
  if (matchRankPos === null) return "skipped";
  if (matchRankPos === 0) return "none of the listed denominations were close";
  return `#${matchRankPos} in the full results list`;
}
export function churchStatus(
  matchRankPos: number | null,
  resultCount: number,
  shown: number,
  query: string,
  dropped: string | null
): string {
  if (resultCount === 0) return "No denominations on this run's list.";
  if (dropped !== null) {
    return `"${dropped}" is not on this run's list any more, so the answer counts as a skip.`;
  }
  if (matchRankPos === 0) return "Recorded as a gap in our database, not as a miss.";
  if (matchRankPos !== null) return `#${matchRankPos} of ${resultCount} on the full results list.`;
  const needle = query.trim();
  if (needle === "") {
    return `${resultCount} denominations this run, in the order the quiz ranked them.`;
  }
  if (shown === 0) {
    return `No denomination matches "${needle}". "None of these are close" is still the answer if none fit.`;
  }
  return `${shown} of ${resultCount} denominations match "${needle}".`;
}
export function accurateLabel(
  fitStance: FeedbackStance | null,
  matchRankPos: number | null
): "yes" | "no" | "skipped" {
  if (fitStance === "fit") return "yes";
  if (fitStance === "close" || fitStance === "off") return "no";
  if (fitStance === "exploring") return "skipped";
  if (matchRankPos === null) return "skipped";
  return matchRankPos === 1 ? "yes" : "no";
}
export function readRunKey(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem("theocompass_final_results");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { timestamp?: unknown };
    return typeof parsed.timestamp === "number" ? `run-${parsed.timestamp}` : null;
  } catch {
    return null;
  }
}
export function readSubmittedRun(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { run?: unknown };
    return typeof parsed.run === "string" ? parsed.run : null;
  } catch {
    return null;
  }
}
export function subscribeSubmitted(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}
export function rememberSubmitted(run: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ run, at: Date.now() }));
  } catch {
  }
}
export function fallbackHref(
  rating: number | null,
  fitStance: FeedbackStance | null,
  familyRank: number | null,
  matchRankPos: number | null,
  familyCount: number
): string {
  const lines = [
    "Quiz feedback",
    "",
    `Quiz experience: ${rating === null ? "not given" : `${rating}/5`}`,
    `Where the match sits for me: ${stanceText(fitStance)}`,
    `Closest denomination's tradition: ${familyText(familyRank, familyCount)}`,
    `Closest denomination on the list: ${churchText(matchRankPos)}`,
    "",
    "(The feedback form could not reach the server, so this is the fallback.)",
  ];
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Quiz feedback")}&body=${encodeURIComponent(
    lines.join("\n")
  )}`;
}
