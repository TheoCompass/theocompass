import {
  isQuizMode,
  optionalId,
  optionalInt,
  optionalLabel,
  optionalNote,
  type QuizMode,
} from "./input-fields";
import { lookupDenomination, lookupFamily, type FeedbackVocabulary } from "./vocabulary";
export const FEEDBACK_STATUSES = ["new", "reviewed", "hidden"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export const FAMILY_RANK_MAX = 64;
export const MATCH_RANK_POS_MAX = 500;
export function parseRank(value: unknown, max: number): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= 0 && value <= max ? value : null;
}
export function parseScope(value: unknown, max: number): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value >= 1 && value <= max ? value : null;
}
export const FEEDBACK_STANCES = ["fit", "close", "off", "exploring"] as const;
export type FeedbackStance = (typeof FEEDBACK_STANCES)[number];
export function parseStance(value: unknown): FeedbackStance | null {
  return typeof value === "string" && (FEEDBACK_STANCES as readonly string[]).includes(value)
    ? (value as FeedbackStance)
    : null;
}
const NOTE_MAX = 500;
const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
export function isFeedbackStatus(value: unknown): value is FeedbackStatus {
  return typeof value === "string" && (FEEDBACK_STATUSES as readonly string[]).includes(value);
}
export function parseAccurate(value: unknown): 0 | 1 | null {
  if (value === true || value === 1) return 1;
  if (value === false || value === 0) return 0;
  return null;
}
export type FeedbackInput = {
  sessionId: string;
  rating: number;
  accurate: 0 | 1 | null;
  fitStance: FeedbackStance | null;
  familyRank: number | null;
  matchRankPos: number | null;
  comment: string | null;
  mode: QuizMode | null;
  topMatchId: string | null;
  topMatchName: string | null;
  answeredCount: number | null;
  appVersion: string | null;
};
type ParseResult = { ok: true; value: FeedbackInput } | { ok: false; error: string };
function quizModeOf(value: unknown): QuizMode | null {
  return isQuizMode(value) ? value : null;
}
export function parseFeedback(
  body: unknown,
  vocabulary: FeedbackVocabulary | null = null,
): ParseResult {
  const payload = (body ?? {}) as Record<string, unknown>;
  const sessionId = typeof payload.sessionId === "string" ? payload.sessionId.trim() : "";
  if (!ID_PATTERN.test(sessionId)) {
    return { ok: false, error: "sessionId must be 8-64 characters of [A-Za-z0-9_-]." };
  }
  if (typeof payload.rating !== "number" || !Number.isInteger(payload.rating)) {
    return { ok: false, error: "rating must be an integer between 1 and 5." };
  }
  if (payload.rating < 1 || payload.rating > 5) {
    return { ok: false, error: "rating must be an integer between 1 and 5." };
  }
  const familiesKnown = Boolean(vocabulary && vocabulary.families.size > 0);
  const churchesKnown = Boolean(vocabulary && vocabulary.denominations.size > 0);
  const familyMax =
    vocabulary && vocabulary.families.size > 0 ? vocabulary.families.size : FAMILY_RANK_MAX;
  const matchMax =
    vocabulary && vocabulary.denominations.size > 0
      ? vocabulary.denominations.size
      : MATCH_RANK_POS_MAX;
  const familyName = lookupFamily(vocabulary, payload.familyName);
  const matchName = lookupDenomination(vocabulary, payload.matchName);
  let familyRank = parseRank(payload.familyRank, familyMax);
  let matchRankPos = parseRank(payload.matchRankPos, matchMax);
  if (familiesKnown && payload.familyName != null && familyName === null) familyRank = null;
  if (churchesKnown && payload.matchName != null && matchName === null) matchRankPos = null;
  const scope = parseScope(payload.matchRankScope, matchMax);
  if (matchRankPos !== null && matchRankPos > 0 && scope !== null && matchRankPos > scope) {
    matchRankPos = null;
  }
  const fitStance = parseStance(payload.fitStance);
  const accurate: 0 | 1 | null =
    fitStance === "exploring"
      ? null
      : fitStance === "fit"
        ? 1
        : fitStance !== null
          ? 0
          : matchRankPos === null
            ? parseAccurate(payload.accurate)
            : matchRankPos === 1
              ? 1
              : 0;
  return {
    ok: true,
    value: {
      sessionId,
      rating: payload.rating,
      accurate,
      fitStance,
      familyRank,
      matchRankPos,
      comment: optionalNote(payload.comment, NOTE_MAX),
      mode: quizModeOf(payload.mode),
      topMatchId: optionalId(payload.topMatchId),
      topMatchName: optionalLabel(payload.topMatchName, 120),
      answeredCount: optionalInt(payload.answeredCount, 1, 200),
      appVersion: optionalLabel(payload.appVersion, 24),
    },
  };
}
