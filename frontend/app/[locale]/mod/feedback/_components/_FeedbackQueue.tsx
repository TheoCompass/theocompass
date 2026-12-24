"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import {
  fetchFeedbackQueue,
  setFeedbackStatus,
  type FeedbackFilter,
  type FeedbackQueue,
  type FeedbackRow,
  type FeedbackStatus,
} from "../../../../../lib/api";
import { isCodeRefused } from "../../../../../lib/http";
import { D1_LIMIT_HEADING, d1LimitMessage, isD1LimitError } from "../../../../../lib/d1-limit";
import { forgetModCode, readModCode, rememberModCode } from "../../../../../lib/mod-code";
import { Button } from "../../../_components/_Button";
import { Dialog } from "../../../_components/_Dialog";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "./_ModHeader";
import { FILTERS, QUEUE_LIMIT, countFor, parseQueueFilter, statusNotice } from "./_feedbackQueueModel";
import { Gate } from "./_FeedbackQueueGate";
import { ErrorPanel, FeedbackCard, Summary } from "./_FeedbackQueueParts";
export function FeedbackQueuePage() {
  const [code, setCode] = useState<string | null>(null);
  const [queue, setQueue] = useState<FeedbackQueue | null>(null);
  const [loading, setLoading] = useState(false);
  const [gateBusy, setGateBusy] = useState(false);
  const [error, setError] = useState<{ heading: string; message: string } | null>(null);
  const [gateError, setGateError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FeedbackFilter>("all");
  const [savingId, setSavingId] = useState<number | null>(null);
  const [pendingHide, setPendingHide] = useState<FeedbackRow | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const gateFetched = useRef(false);
  useEffect(() => {
    const read = () =>
      setFilter(parseQueueFilter(new URLSearchParams(window.location.search).get("filter")));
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
      setError(
        isD1LimitError(err)
          ? { heading: D1_LIMIT_HEADING, message: d1LimitMessage(err) }
          : {
              heading: "Could not load the feedback queue",
              message: err instanceof Error ? err.message : "Could not load the feedback queue.",
            },
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    const stored = readModCode();
    if (stored) setCode(stored);
  }, []);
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
              : "Could not reach the API.",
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
      setQueue((current) =>
        current
          ? {
              ...current,
              feedback: current.feedback.map((item) => (item.id === updated.id ? updated : item)),
            }
          : current,
      );
      setNotice({ tone: "ok", text: statusNotice(row, status) });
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
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-3xl px-5 py-8 md:px-8 md:py-10"
      >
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
