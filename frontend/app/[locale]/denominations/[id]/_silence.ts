/**
 * Copy for a stored silence on a tradition's page. A silence is not a blank
 * answer and not an inference: apathetic silence says the question does not
 * apply, hostile silence rejects the question's premise. Its citations and
 * inferred bases render through the same Citation component as any stance.
 */
export type SilenceTone = "apathetic" | "hostile";

export const SILENCE_STANCE_COPY: Record<
  SilenceTone,
  { headline: string; detail: string }
> = {
  apathetic: {
    headline: "The question doesn’t apply",
    detail: "This tradition treats the question as outside its beliefs.",
  },
  hostile: {
    headline: "The question is rejected",
    detail: "This tradition rejects the premise, not just the options.",
  },
};

export function silenceToneOf(stance: {
  silence_type?: string | null;
}): SilenceTone | null {
  return stance.silence_type === "apathetic" || stance.silence_type === "hostile"
    ? stance.silence_type
    : null;
}
