"use client";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Check } from "lucide-react";
import { Link } from "../../../../i18n/navigation";
import { createClientId, submitQuizFeedback, type FeedbackStance } from "../../../../lib/api";
import { trackEvent } from "../../../../lib/gtag";
import { APP_VERSION } from "../../../../lib/site";
import { Button } from "../../_components/_Button";
import { SectionIntro } from "../../_components/_Heading";
import { SupportCallout } from "../../_components/_SupportCallout";
import { SHELL_GUTTERS, WIDTHS } from "./_Shell";
import { FeedbackForm } from "./quiz/_FeedbackForm";
import {
  CONTACT_EMAIL,
  accurateLabel,
  fallbackHref,
  familyFor,
  readRunKey,
  readSubmittedRun,
  rememberSubmitted,
  subscribeSubmitted,
  type FamilyPlace,
  type FeedbackFamily,
  type FeedbackTopMatch,
  type PickerAnswer,
} from "./quiz/_feedback-model";
export type { FeedbackFamily, FeedbackTopMatch } from "./quiz/_feedback-model";
type Phase = "idle" | "sending" | "failed";
export function PostQuizFeedback({
  mode,
  familyMatches,
  results,
  topMatch,
  answeredCount,
  enabled = true,
}: {
  mode: "quick" | "standard" | "deep";
  familyMatches: FeedbackFamily[];
  results: Array<{ id: string; name: string; family?: string }>;
  topMatch: FeedbackTopMatch | null;
  answeredCount: number;
  enabled?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [sentHere, setSentHere] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [fitStance, setFitStance] = useState<FeedbackStance | null>(null);
  const [answer, setAnswer] = useState<PickerAnswer | null>(null);
  const [comment, setComment] = useState("");
  const [sessionId] = useState(() => createClientId());
  const [runKey] = useState<string | null>(() => readRunKey());
  const starRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const confirmationRef = useRef<HTMLDivElement | null>(null);
  const failureRef = useRef<HTMLDivElement | null>(null);
  const focusRatingAfterRetryRef = useRef(false);
  const headingId = useId();
  const submittedRun = useSyncExternalStore(subscribeSubmitted, readSubmittedRun, () => null);
  const alreadySent = runKey !== null && submittedRun === runKey;
  const familyPlaces = useMemo<FamilyPlace[]>(
    () => familyMatches.map((family, index) => ({ name: family.family, pos: index + 1 })),
    [familyMatches]
  );
  const churches = useMemo(
    () =>
      results.map((denom, index) => ({
        id: denom.id,
        name: denom.name,
        pos: index + 1,
        family: denom.family,
      })),
    [results]
  );
  const chosenChurch =
    answer?.kind === "pick" ? churches.find((church) => church.id === answer.id) ?? null : null;
  const churchPos =
    answer === null ? null : answer.kind === "none" ? 0 : chosenChurch?.pos ?? null;
  const droppedChurch = answer?.kind === "pick" && chosenChurch === null ? answer.name : null;
  const familySent = familyFor(answer, chosenChurch, familyPlaces);
  useEffect(() => {
    if (sentHere) confirmationRef.current?.focus();
  }, [sentHere]);
  useEffect(() => {
    if (phase === "failed") {
      failureRef.current?.focus();
    } else if (phase === "idle" && focusRatingAfterRetryRef.current) {
      focusRatingAfterRetryRef.current = false;
      starRefs.current[(rating ?? 1) - 1]?.focus();
    }
  }, [phase, rating]);
  function selectRating(value: number): void {
    setRating(Math.min(5, Math.max(1, value)));
  }
  function selectStance(value: FeedbackStance): void {
    setFitStance(fitStance === value ? null : value);
  }
  function onStarsKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const current = rating ?? 0;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") next = current >= 5 ? 1 : current + 1;
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown")
      next = current <= 1 ? 5 : current - 1;
    else if (event.key === "Home") next = 1;
    else if (event.key === "End") next = 5;
    if (next === null) return;
    event.preventDefault();
    setRating(next);
    starRefs.current[next - 1]?.focus();
  }
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (phase === "sending" || rating === null) return;
    setPhase("sending");
    const trimmed = comment.trim();
    const outcome = await submitQuizFeedback({
      sessionId,
      rating,
      fitStance,
      familyRank: familySent.rank,
      familyName: familySent.name,
      matchRankPos: churchPos,
      matchName: chosenChurch?.name ?? null,
      matchRankScope: results.length,
      comment: trimmed === "" ? null : trimmed,
      mode,
      topMatchId: topMatch?.kind === "denomination" ? topMatch.id : null,
      topMatchName: topMatch?.name ?? null,
      answeredCount,
      appVersion: APP_VERSION,
    });
    if (outcome === "failed") {
      setPhase("failed");
      return;
    }
    if (runKey !== null) rememberSubmitted(runKey);
    trackEvent("quiz_feedback_submitted", {
      quiz_mode: mode,
      rating,
      rating_metric: "experience",
      fit_stance: fitStance ?? "skipped",
      family_rank: familySent.rank ?? "skipped",
      match_rank_pos: churchPos ?? "skipped",
      accurate: accurateLabel(fitStance, churchPos),
      has_comment: trimmed !== "",
      outcome,
    });
    setPhase("idle");
    setSentHere(true);
  }
  if (!enabled) return null;
  const sent = alreadySent || sentHere;
  return (
    <div className={`mx-auto w-full ${WIDTHS.page} ${SHELL_GUTTERS} pb-12`}>
      <section
        id="feedback"
        aria-labelledby={headingId}
        className="card mx-auto mt-8 max-w-[64rem] p-5 md:p-7"
      >
        <header>
          <SectionIntro
            id={headingId}
            level={2}
            eyebrow="Your feedback"
            title="How did that go?"
            lede="Anonymous. Nothing you type is published."
          />
        </header>

        {sent ? (
          <>
            <div
              ref={confirmationRef}
              role="status"
              tabIndex={-1}
              className="well mt-6 flex items-start gap-3 p-4 focus:outline-none"
            >
              <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-cerulean-800" />
              <div>
                <p className="text-control font-semibold text-ink">Thank you — that is recorded.</p>
                <p className="mt-1 text-meta leading-relaxed text-ink-soft">
                  It is counted in the collective results, anonymously. Nothing else is asked of you.
                </p>
              </div>
            </div>
            {/* Outside the live region, and only after submitting. */}
            <p className="mt-3 text-meta leading-relaxed text-ink-muted">
              This is an open beta and it changes most weeks —{" "}
              <Link
                href="/changelog"
                className="underline decoration-rule-strong underline-offset-2 hover:text-ink"
              >
                see what changed
              </Link>
              .
            </p>
            <SupportCallout compact className="mt-4" />
          </>
        ) : phase === "failed" ? (
          <div
            ref={failureRef}
            role="alert"
            tabIndex={-1}
            className="mt-6 rounded-card border border-punch-500/40 bg-punch-50 p-4 focus:outline-none"
          >
            <p className="text-control font-semibold text-ink">That did not go through.</p>
            <p className="mt-1.5 text-meta leading-relaxed text-ink-soft">
              Your result is untouched and nothing was lost by trying. Send it again, or write to{" "}
              <a
                href={fallbackHref(
                  rating,
                  fitStance,
                  familySent.rank,
                  churchPos,
                  familyPlaces.length
                )}
                className="underline hover:text-ink"
              >
                {CONTACT_EMAIL}
              </a>{" "}
              if it keeps failing.
            </p>
            <Button
              size="sm"
              onClick={() => {
                focusRatingAfterRetryRef.current = true;
                setPhase("idle");
              }}
              className="mt-3"
            >
              Try again
            </Button>
          </div>
        ) : (
          <FeedbackForm
            rating={rating}
            fitStance={fitStance}
            comment={comment}
            phase={phase}
            topMatch={topMatch}
            churches={churches}
            answer={answer}
            churchPos={churchPos}
            droppedChurch={droppedChurch}
            familySent={familySent}
            familyCount={familyPlaces.length}
            resultCount={results.length}
            starRefs={starRefs}
            onRate={selectRating}
            onStarsKeyDown={onStarsKeyDown}
            onSelectStance={selectStance}
            onAnswer={setAnswer}
            onComment={setComment}
            onSubmit={(event) => void handleSubmit(event)}
          />
        )}
      </section>
    </div>
  );
}
