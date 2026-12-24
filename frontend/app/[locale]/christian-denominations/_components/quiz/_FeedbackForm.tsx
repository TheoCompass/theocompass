"use client";
import { useId, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { Star } from "lucide-react";
import type { FeedbackStance } from "../../../../../lib/api";
import { Button } from "../../../_components/_Button";
import { FeedbackPicker } from "./_FeedbackPicker";
import {
  CHURCH_COVERAGE,
  NOTE_MAX,
  RATING_LABELS,
  STANCE_OPTIONS,
  churchStatus,
  type FeedbackTopMatch,
  type PickerAnswer,
  type PickerOption,
} from "./_feedback-model";
function choiceClass(active: boolean): string {
  return `min-h-[44px] rounded-card border px-3 py-1.5 text-left text-control font-semibold transition-colors ${
    active
      ? "border-cerulean-700 bg-cerulean-100 text-cerulean-900"
      : "border-rule bg-paper text-ink-soft hover:border-rule-strong hover:text-ink"
  }`;
}
export interface FeedbackFormProps {
  rating: number | null;
  fitStance: FeedbackStance | null;
  comment: string;
  phase: "idle" | "sending";
  topMatch: FeedbackTopMatch | null;
  churches: PickerOption[];
  answer: PickerAnswer | null;
  churchPos: number | null;
  droppedChurch: string | null;
  familySent: { rank: number | null; name: string | null };
  familyCount: number;
  resultCount: number;
  starRefs: RefObject<Array<HTMLButtonElement | null>>;
  onRate: (value: number) => void;
  onStarsKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onSelectStance: (value: FeedbackStance) => void;
  onAnswer: (answer: PickerAnswer | null) => void;
  onComment: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}
export function FeedbackForm({
  rating,
  fitStance,
  comment,
  phase,
  topMatch,
  churches,
  answer,
  churchPos,
  droppedChurch,
  familySent,
  familyCount,
  resultCount,
  starRefs,
  onRate,
  onStarsKeyDown,
  onSelectStance,
  onAnswer,
  onComment,
  onSubmit,
}: FeedbackFormProps) {
  const ratingId = useId();
  const noteId = useId();
  const helpId = useId();
  const stanceHelpId = useId();
  const matchHelpId = useId();
  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-5">
      <div>
        <span id={ratingId} className="meta block">
          How was the quiz overall?
        </span>
        <div
          role="radiogroup"
          aria-labelledby={ratingId}
          aria-describedby={helpId}
          onKeyDown={onStarsKeyDown}
          className="mt-1 flex items-center gap-1"
        >
          {[1, 2, 3, 4, 5].map((value) => {
            const filled = rating !== null && value <= rating;
            const selected = rating === value;
            return (
              <button
                key={value}
                ref={(element) => {
                  starRefs.current[value - 1] = element;
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={`${value} out of 5 — ${RATING_LABELS[value - 1]}`}
                tabIndex={selected || (rating === null && value === 1) ? 0 : -1}
                onClick={() => onRate(value)}
                className="rounded-card p-2.5 transition-transform hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cerulean-600"
              >
                <Star
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className={`h-7 w-7 ${
                    filled ? "fill-current text-cerulean-800" : "text-rule-strong"
                  }`}
                />
              </button>
            );
          })}
          <span className="ml-2 text-meta text-ink-soft" aria-live="polite">
            {rating === null ? "Pick 1 to 5" : RATING_LABELS[rating - 1]}
          </span>
        </div>
        <span id={helpId} className="sr-only">
          Five stars is the best experience. The match itself is judged by the two questions below:
          first how close it is to where you actually are, then which denomination is closest to
          your church. Arrow keys move between the stars.
        </span>
      </div>

      {topMatch && (
        <fieldset>
          <legend className="meta">
            How close is the top {topMatch.kind === "family" ? "family" : "match"}?
          </legend>
          <p className="mt-1 text-meta leading-relaxed text-ink-muted">
            {topMatch.kind === "family" ? "Top family: " : "Top match: "}
            <strong className="font-semibold text-ink-soft">{topMatch.name}</strong>
          </p>
          <div
            role="group"
            aria-label={`How close the top ${topMatch.kind === "family" ? "family" : "match"} is`}
            aria-describedby={stanceHelpId}
            className="mt-2 flex flex-wrap gap-2"
          >
            {STANCE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={fitStance === option.value}
                onClick={() => onSelectStance(option.value)}
                className={choiceClass(fitStance === option.value)}
              >
                <span className="block">{option.label}</span>
                <span className="mt-0.5 block text-meta font-normal text-ink-muted">
                  {option.hint}
                </span>
              </button>
            ))}
          </div>
          <span id={stanceHelpId} className="sr-only">
            Four answers, one tap. I&rsquo;m exploring means there is no church to compare the match
            against; it is counted as its own answer, not as a wrong match. Pressing an answer again
            clears it.
          </span>
        </fieldset>
      )}

      <fieldset>
        <legend className="meta">Which is closest to your church?</legend>
        {!topMatch && (
          <p className="mt-1 text-meta leading-relaxed text-ink-muted">
            This run had no match to judge.
          </p>
        )}
        <span id={matchHelpId} className="sr-only">
          Optional, numbered the way the dashboard above numbers it. Type to narrow the list; arrows
          move, Enter picks, Escape closes. &ldquo;None of these are close&rdquo; counts as a gap in
          the data, not a miss.
        </span>

        {churches.length === 0 ? (
          <p className="mt-2 text-meta leading-relaxed text-ink-muted">
            This run has no ranked list to judge.
          </p>
        ) : (
          <div className="mt-3">
            <FeedbackPicker
              label="Closest denomination"
              hideLabel
              placeholder="Type a few letters, e.g. bapt"
              coverageName={CHURCH_COVERAGE}
              options={churches}
              answer={answer}
              onChange={onAnswer}
              status={(shown, query) =>
                churchStatus(churchPos, resultCount, shown, query, droppedChurch)
              }
              helpId={matchHelpId}
            />
            {familySent.name !== null && familySent.rank !== null && (
              <p className="mt-2 text-meta leading-relaxed text-ink-muted">
                Filed under{" "}
                <strong className="font-semibold text-ink-soft">{familySent.name}</strong>{" "}
                &middot; <span className="num">#{familySent.rank}</span> of{" "}
                <span className="num">{familyCount}</span>
              </p>
            )}
          </div>
        )}
      </fieldset>

      <div>
        <label htmlFor={noteId} className="meta block">
          Anything else?
        </label>
        <textarea
          id={noteId}
          value={comment}
          onChange={(event) => onComment(event.target.value)}
          rows={2}
          maxLength={NOTE_MAX}
          placeholder="One line is plenty — what felt off, or what felt right."
          className="field mt-1 w-full bg-paper px-3 py-2 text-control text-ink placeholder:text-ink-muted"
        />
        <p className="mt-1 flex flex-wrap justify-between gap-2 text-meta text-ink-muted">
          <span>Read by a moderator. Never published.</span>
          <span className="num">
            {comment.length}/{NOTE_MAX}
          </span>
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={rating === null || phase === "sending"} loading={phase === "sending"}>
          {phase === "sending" ? "Sending…" : "Send feedback"}
        </Button>
        <span className="text-meta text-ink-muted">
          {rating === null ? "Only a rating is required." : "No sign-up, no follow-up email."}
        </span>
      </div>
    </form>
  );
}
