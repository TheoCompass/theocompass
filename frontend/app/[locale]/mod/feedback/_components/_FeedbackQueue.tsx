"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import {
  fetchFeedbackQueue,
  setFeedbackStatus,
  type FeedbackCounts,
  type FeedbackFilter,
  type FeedbackQueue,
  type FeedbackRow,
  type FeedbackStatus,
} from "../../../../../lib/api";
import { isCodeRefused } from "../../../../../lib/http";
import { D1_LIMIT_HEADING, d1LimitMessage, isD1LimitError } from "../../../../../lib/d1-limit";
import { forgetModCode, readModCode, rememberModCode } from "../../../../../lib/mod-code";
import { Button } from "../../../_components/_Button";
import { CodeGateField, CodeGateSubmit } from "../../../_components/_CodeGate";
import { Dialog } from "../../../_components/_Dialog";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "./_ModHeader";

/**
 * The moderator's half of the feedback card: the notes readers chose to write,
 * newest first, with one control per row.
 *
 * Two things this page refuses to do. It never shows a rating without its
 * context (which question it answered, the match it was about, what they said
 * about it, which build), and it never edits the words -- the body of a PATCH is
 * a status and nothing else.
 *
 * `hidden` is the one action with a public consequence: the aggregate endpoint
 * filters those rows out, so the average and the accuracy figure on the landing
 * page move when a row is hidden. The notice after the click says so, rather
 * than leaving the moderator to discover it later.
 */

/** The queue's ceiling. The worker caps `limit` at 200, and so do we. */
const QUEUE_LIMIT = 200;

const FILTERS: Array<{ value: FeedbackFilter; label: string }> = [
  { value: "commented", label: "With a note" },
  { value: "new", label: "New" },
  { value: "reviewed", label: "Reviewed" },
  { value: "hidden", label: "Hidden" },
  { value: "all", label: "All" },
];

const STATUSES: Array<{ value: FeedbackStatus; label: string }> = [
  { value: "new", label: "New" },
  { value: "reviewed", label: "Reviewed" },
  { value: "hidden", label: "Hidden" },
];

function countFor(filter: FeedbackFilter, counts: FeedbackCounts): number {
  if (filter === "commented") return counts.commented;
  if (filter === "all") return counts.new + counts.reviewed + counts.hidden;
  return counts[filter];
}

/**
 * Where the reader actually is, in the moderator's words (0008). Printed first
 * because it is the answer the published accuracy follows, and because
 * "exploring" is the sentence a reader with no church could not say before.
 */
function stancePart(stance: FeedbackRow["fitStance"]): string | null {
  if (stance === "fit") return "match is about where they are";
  if (stance === "close") return "close, but not quite";
  if (stance === "off") return "not close to where they are";
  if (stance === "exploring") return "exploring, no church to compare against";
  return null;
}

/**
 * Where the closest denomination sat, in the moderator's words.
 *
 * The position is the answer; the family beside it is context, read off that row
 * rather than asked for, so it is printed as a gloss: a denomination at #77 whose
 * family is #4 says "the nearest one is in a tradition near the top, but the
 * denomination itself is deep in the list". Both come from the same pick, so a row
 * has both or neither.
 *
 * `0` is the card's escape hatch ("none of these are close") and is an answer
 * about coverage, not a gap: it is printed as one, and it carries no family. A `0`
 * family rank can only come from a row written by the old fallback box, where it
 * meant none of the listed families fit; it is printed as that rather than
 * dropped. A row with no position is either a skip or a submission from before the
 * picker existed, and the `accurate` boolean is all that can be said about it; a
 * legacy "no" gets its own wording rather than a guessed position, because the
 * queue must not invent how far off the match was.
 */
function familyPart(rank: FeedbackRow["familyRank"]): string | null {
  if (rank === 0) return "no tradition fit";
  if (typeof rank === "number") return `tradition #${rank}`;
  return null;
}

function churchPart(pos: FeedbackRow["matchRankPos"]): string | null {
  if (pos === 0) return "none of the listed denominations were close";
  if (typeof pos === "number") return `nearest denomination #${pos} in the list`;
  return null;
}

/**
 * The match answer as one line. The stance comes first and the position follows
 * it as the detail, because the stance is the question every reader could
 * answer: a row that says "not close" and names #1 is the disagreement worth
 * reading, and it used to be indistinguishable from a plain hit.
 */
function matchLabel(row: FeedbackRow): string {
  const stance = stancePart(row.fitStance);
  const family = familyPart(row.familyRank);
  const church = churchPart(row.matchRankPos);
  const position = church && family ? `${church} (${family})` : church ?? family;
  if (stance && position) return `${stance}; ${position}`;
  if (stance) return stance;
  if (position) return position;
  if (row.accurate === true) return "#1 was the best match";
  if (row.accurate === false) return "no match fitted (stance and position not given)";
  return "skipped the match questions";
}

/**
 * Which question the stars answered. The card used to ask how close the match
 * felt; it now asks how the quiz felt overall. A number from the queue is
 * otherwise ambiguous, and a missing value means the row predates the change
 * (or the API has not been redeployed yet), so it is labelled as the old one.
 */
function ratingMetricLabel(metric: FeedbackRow["ratingMetric"]): string {
  return metric === "experience" ? "quiz experience" : "match fit";
}

/**
 * SQLite's `datetime('now')` is `YYYY-MM-DD HH:MM:SS` in UTC, which Safari will
 * not parse. Turning it into a real ISO string first is the difference between a
 * date and "Invalid Date" on half the phones this is read on.
 */
function formatWhen(value: string | null): string {
  if (!value) return "no timestamp";
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? `${value.replace(" ", "T")}Z`
    : value;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** The tallies, with the current view marked so the list has a denominator too. */
function Summary({
  filter,
  counts,
  shown,
}: {
  filter: FeedbackFilter;
  counts: FeedbackCounts;
  shown: number;
}) {
  const total = countFor(filter, counts);
  return (
    <section
      aria-label="Queue summary"
      className="card mt-5 p-4 md:p-5"
    >
      <p className="mt-3 text-meta leading-relaxed text-ink-muted">
        Showing <span className="num font-semibold text-ink-soft">{shown}</span>
        {total > shown ? (
          <>
            {" "}
            of <span className="num font-semibold text-ink-soft">{total}</span> — older
            rows are past the {QUEUE_LIMIT}-row limit.
          </>
        ) : (
          " of the queue."
        )}{" "}
        Hiding a row takes it out of the published average, the top-1 figure and the rank
        breakdown; the note itself is never published.
      </p>
    </section>
  );
}

function ErrorPanel({
  heading,
  message,
  onRetry,
}: {
  heading: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="mt-6 rounded-card border border-punch-500/40 bg-punch-50 p-4 md:p-5">
      <p className="flex items-center gap-2 text-body font-semibold text-punch-ink">
        <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        {heading}
      </p>
      <p className="mt-2 text-meta leading-relaxed text-ink-soft">{message}</p>
      <Button variant="secondary" size="sm" icon={RotateCcw} onClick={onRetry} className="mt-3">
        Try again
      </Button>
    </div>
  );
}

/**
 * The gate.
 *
 * The code is never checked in the browser: the attempt *is* a queue request, so
 * a wrong code fails for the same reason a wrong PATCH fails, and there is no
 * second endpoint to keep in step with this one.
 *
 * The development hint is the same one the README gives -- `ADMIN_CODE` is unset
 * locally, so the worker falls back to `mod`. It is compiled out of a production
 * build, where it would be actively unhelpful.
 */
function Gate({
  onSubmit,
  busy,
  error,
}: {
  onSubmit: (code: string) => void;
  busy: boolean;
  error: string | null;
}) {
  const [code, setCode] = useState("");

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-md px-5 py-12 md:py-16">
      {/* The gate is the narrowest column in the app — one field and its code —
          so it keeps a `max-w-md` box rather than a `Container` width. Its
          typography is the header recipe: eyebrow, h1, lede. */}
      <SectionIntro
        level={1}
        size="heading"
        eyebrow="Moderator"
        title="The feedback queue"
        lede="The notes left at the end of a quiz, newest first, with the rating and the match they were about. Same code as the roadmap."
      />

      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(code.trim());
        }}
        className="mt-6"
      >
        <CodeGateField id="mod-code" value={code} onChange={setCode} busy={busy}>
          <CodeGateSubmit busy={busy} disabled={!code.trim()} />
        </CodeGateField>
      </form>

      {error && (
        <p role="alert" className="mt-3 text-meta leading-snug font-medium text-punch-ink">
          {error}
        </p>
      )}

      {process.env.NODE_ENV === "development" && (
        <p className="mt-4 text-meta text-ink-muted">
          Local dev only: the code is <code className="text-ink-soft">mod</code> until{" "}
          <code className="text-ink-soft">ADMIN_CODE</code> is set.
        </p>
      )}

      <p className="mt-8 border-t border-rule pt-3 text-meta leading-relaxed text-ink-muted">
        This page is a speed bump, not authentication: the code keeps a stranger out of the queue,
        and nothing here is personal data. It lasts for this tab, and the roadmap accepts the same
        one.
      </p>
    </main>
  );
}

/** One row: what they said, in their words, then the tri-state control. */
function FeedbackCard({
  row,
  busy,
  saving,
  onStatus,
}: {
  row: FeedbackRow;
  /** A write is in flight somewhere in the queue; every control waits for it. */
  busy: boolean;
  /** The write in flight is this row's. */
  saving: boolean;
  onStatus: (row: FeedbackRow, status: FeedbackStatus) => void;
}) {
  const context = [
    row.mode ? row.mode : null,
    row.answeredCount === null ? null : `${row.answeredCount} answered`,
    row.appVersion ? `app ${row.appVersion}` : null,
    row.dataVersion ? `data ${row.dataVersion}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className="card p-4 md:p-5">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-meta text-ink-soft">
          <span className="num text-body font-semibold text-ink">
            {row.rating === null ? "—" : row.rating}
            <span className="text-meta text-ink-muted">/5</span>
          </span>
          <span className="text-meta text-ink-muted">{ratingMetricLabel(row.ratingMetric)}</span>
          <span aria-hidden="true">&middot;</span>
          <span>{matchLabel(row)}</span>
          {row.topMatchName && (
            <>
              <span aria-hidden="true">&middot;</span>
              <span>{row.topMatchName}</span>
            </>
          )}
        </p>
        <p className="meta">{formatWhen(row.createdAt)}</p>
      </header>

      {row.comment ? (
        <blockquote className="mt-3 border-l-2 border-rule pl-3 text-body leading-relaxed whitespace-pre-wrap text-ink">
          {row.comment}
        </blockquote>
      ) : (
        <p className="mt-3 text-meta text-ink-muted">No note &mdash; a rating only.</p>
      )}

      <footer className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-rule pt-3">
        <p className="text-meta text-ink-muted" aria-busy={saving}>
          <span className="num">#{row.id}</span>
          {context ? ` · ${context}` : ""}
          {saving && <span className="ml-1.5">· saving&hellip;</span>}
        </p>

        <div
          role="group"
          aria-label={`Status for feedback ${row.id}`}
          className="flex flex-wrap gap-1.5"
        >
          {STATUSES.map((option) => {
            const active = row.status === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => onStatus(row, option.value)}
                disabled={active || busy}
                aria-pressed={active}
                className={`meta inline-flex min-h-[44px] items-center rounded-card border px-2 py-1 transition-colors disabled:cursor-default ${
                  active
                    ? "border-cerulean-900 bg-cerulean-900 text-paper"
                    : "border-rule text-ink-soft hover:bg-muted-soft hover:text-ink"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </footer>
    </article>
  );
}

export function FeedbackQueuePage() {
  const [code, setCode] = useState<string | null>(null);
  const [queue, setQueue] = useState<FeedbackQueue | null>(null);
  const [loading, setLoading] = useState(false);
  const [gateBusy, setGateBusy] = useState(false);
  /** A heading and a body, like the roadmap: a quota outage is not a broken queue. */
  const [error, setError] = useState<{ heading: string; message: string } | null>(null);
  const [gateError, setGateError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FeedbackFilter>("all");
  const [savingId, setSavingId] = useState<number | null>(null);
  const [pendingHide, setPendingHide] = useState<FeedbackRow | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  /**
   * Set when the gate has already fetched the first page. Without it, unlocking
   * would request the same page twice: once to check the code, once because
   * `code` changed and the effect below re-reads the queue.
   */
  const gateFetched = useRef(false);

  // The chosen view lives in `?filter=` so a moderator can bookmark a queue
  // (or send the link to another moderator) and browser back/forward work.
  // `all` is the default and carries no query parameter.
  useEffect(() => {
    const read = () => {
      const raw = new URLSearchParams(window.location.search).get("filter");
      const allowed: FeedbackFilter[] = ["commented", "all", "new", "reviewed", "hidden"];
      setFilter(
        raw !== null && (allowed as string[]).includes(raw)
          ? (raw as FeedbackFilter)
          : "all",
      );
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  function chooseFilter(next: FeedbackFilter) {
    setFilter(next);
    const url = new URL(window.location.href);
    if (next === "all") url.searchParams.delete("filter");
    else url.searchParams.set("filter", next);
    window.history.replaceState(window.history.state, "", url.toString());
  }

  const load = useCallback(async (activeCode: string, activeFilter: FeedbackFilter) => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchFeedbackQueue(activeCode, {
        filter: activeFilter,
        limit: QUEUE_LIMIT,
      });
      setQueue(next);
      setCode(activeCode);
      setGateError(null);
    } catch (err) {
      if (isCodeRefused(err)) {
        forgetModCode();
        setQueue(null);
        setCode(null);
        setGateError("That code is no longer accepted.");
        return;
      }
      // The API already turned a depleted allowance into a D1LimitError; saying
      // "could not load the queue" would blame the wrong thing entirely.
      setError(
        isD1LimitError(err)
          ? { heading: D1_LIMIT_HEADING, message: d1LimitMessage(err) }
          : {
              heading: "Could not load the feedback queue",
              message: err instanceof Error ? err.message : "Could not load the feedback queue.",
            }
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // A stored code is taken at face value and tried once: the queue request is the
  // check, so a bad code costs one 401 rather than an extra round trip.
  useEffect(() => {
    const stored = readModCode();
    if (stored) setCode(stored);
  }, []);

  /**
   * One request per code/filter pair. The filter is the worker's job
   * (`?commented=1`, `?status=`), not a local `.filter()`: a client-side filter
   * over one page would hide notes that live past the limit.
   */
  useEffect(() => {
    if (!code) return;
    if (gateFetched.current) {
      gateFetched.current = false;
      return;
    }
    void load(code, filter);
  }, [code, filter, load]);

  const unlock = async (candidate: string) => {
    if (!candidate || gateBusy) return;
    setGateBusy(true);
    setGateError(null);
    try {
      const next = await fetchFeedbackQueue(candidate, { filter, limit: QUEUE_LIMIT });
      rememberModCode(candidate);
      gateFetched.current = true;
      setQueue(next);
      setError(null);
      setNotice(null);
      setCode(candidate);
    } catch (err) {
      setGateError(
        isCodeRefused(err)
          ? "That code was not accepted."
          : isD1LimitError(err)
            ? d1LimitMessage(err)
            : err instanceof Error
              ? err.message
              : "Could not reach the API."
      );
    } finally {
      setGateBusy(false);
    }
  };

  const lock = () => {
    forgetModCode();
    setCode(null);
    setQueue(null);
    setError(null);
    setNotice(null);
    setGateError(null);
  };

  const changeStatus = async (row: FeedbackRow, status: FeedbackStatus) => {
    if (!code || savingId !== null) return;
    setSavingId(row.id);
    setNotice(null);
    try {
      const updated = await setFeedbackStatus(row.id, status, code);
      // Move the row first so the click lands, then re-read the queue: the
      // counts and the membership of a filtered view are the worker's answers.
      setQueue((current) =>
        current
          ? {
              ...current,
              feedback: current.feedback.map((item) => (item.id === updated.id ? updated : item)),
            }
          : current
      );
      setNotice({
        tone: "ok",
        text:
          status === "hidden"
            ? `Feedback ${row.id} is hidden. It no longer counts towards the published figures.`
            : `Feedback ${row.id} marked ${status}.`,
      });
      await load(code, filter);
    } catch (err) {
      if (isCodeRefused(err)) {
        lock();
        setGateError("That code is no longer accepted.");
        return;
      }
      setNotice({
        tone: "bad",
        text: err instanceof Error ? err.message : "Could not update that row.",
      });
    } finally {
      setSavingId(null);
      setPendingHide(null);
    }
  };

  const requestStatus = (row: FeedbackRow, status: FeedbackStatus) => {
    // Hiding is the one status with a public consequence: the published
    // averages and accuracy leave this row out. The other two are reversible
    // and stay one click.
    if (status === "hidden") {
      setPendingHide(row);
      return;
    }
    void changeStatus(row, status);
  };

  if (!code) {
    return (
      <div className="min-h-screen bg-paper">
        <ModHeader unlocked={false} />
        <Gate onSubmit={unlock} busy={gateBusy} error={gateError} />
      </div>
    );
  }

  const checking = loading && queue === null;

  return (
    <div className="min-h-screen bg-paper">
      <ModHeader unlocked onLock={lock} />
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-3xl px-5 py-8 md:px-8 md:py-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <SectionIntro level={1} size="heading" eyebrow="Moderator" title="Feedback queue" />
          <Button
            variant="secondary"
            size="sm"
            icon={RotateCcw}
            loading={loading}
            onClick={() => void load(code, filter)}
          >
            Refresh
          </Button>
        </div>

        {queue && <Summary filter={filter} counts={queue.counts} shown={queue.feedback.length} />}

        <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Filter the queue">
          {FILTERS.map((option) => {
            const active = filter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => chooseFilter(option.value)}
                className={`meta inline-flex min-h-[44px] items-center gap-1.5 rounded-card border px-2 py-1 transition-colors ${
                  active
                    ? "border-cerulean-900 bg-cerulean-900 text-paper"
                    : "border-rule text-ink-soft hover:bg-muted-soft hover:text-ink"
                }`}
              >
                {option.label}
                {queue && (
                  <span
                    className={`num font-semibold ${
                      active ? "text-paper/70" : "text-ink-muted"
                    }`}
                  >
                    {countFor(option.value, queue.counts)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {notice && (
          <p
            role="status"
            aria-live="polite"
            className={`mt-4 rounded-card border p-2.5 text-meta ${
              notice.tone === "ok"
                ? "border-cerulean-900/30 bg-cerulean-50 text-cerulean-900"
                : "border-punch-500/40 bg-punch-50 text-punch-ink"
            }`}
          >
            {notice.text}
          </p>
        )}

        {error ? (
          <ErrorPanel
            heading={error.heading}
            message={error.message}
            onRetry={() => void load(code, filter)}
          />
        ) : checking ? (
          <p className="mt-6 text-body text-ink-muted" role="status">
            Loading the queue&hellip;
          </p>
        ) : queue && queue.feedback.length === 0 ? (
          <p className="card mt-6 p-4 text-body text-ink-soft">
            {filter === "commented" ? "Nobody has left a note yet." : "Nothing in this pile."}
          </p>
        ) : queue ? (
          <div className="mt-4 space-y-3" aria-busy={loading}>
            {queue.feedback.map((row) => (
              <FeedbackCard
                key={row.id}
                row={row}
                busy={savingId !== null}
                saving={savingId === row.id}
                onStatus={requestStatus}
              />
            ))}
          </div>
        ) : null}
      </main>

      {pendingHide !== null && (
        <Dialog
          open
          onClose={() => {
            if (savingId === null) setPendingHide(null);
          }}
          eyebrow="Feedback"
          title="Hide this feedback?"
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPendingHide(null)}
                disabled={savingId !== null}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                tone="danger"
                loading={savingId === pendingHide.id}
                onClick={() => void changeStatus(pendingHide, "hidden")}
              >
                Hide feedback
              </Button>
            </>
          }
        >
          <p>
            Hidden feedback no longer counts towards the published averages and accuracy
            figures. The note stays in the queue, and you can set it back to New or Reviewed
            later.
          </p>
          <p className="mt-2 text-meta text-ink-muted">
            <span className="num">#{pendingHide.id}</span>
            {pendingHide.rating !== null ? ` · rating ${pendingHide.rating}/5` : ""}
          </p>
        </Dialog>
      )}
    </div>
  );
}
