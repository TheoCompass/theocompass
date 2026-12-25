"use client";
import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Mail, RotateCcw, Send } from "lucide-react";
import {
  createMailCampaign,
  fetchMailCampaign,
  fetchMailCampaigns,
  retryMailCampaign,
  sendMailCampaignBatch,
  type MailCampaign,
  type MailCampaignFailure,
  type MailCampaigns,
} from "../../../../../lib/api";
import { isCodeRefused } from "../../../../../lib/http";
import { Button } from "../../../_components/_Button";
import { Heading } from "../../../_components/_Heading";

const SUBJECT_MAX = 200;
const BODY_MAX = 20000;

function formatWhen(value: string): string {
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

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "The request failed.";
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="inline">{label} </dt>
      <dd className="num inline font-semibold text-ink">{value}</dd>
    </div>
  );
}

export function EmailFoundingMembers({
  code,
  memberCount,
}: {
  code: string;
  memberCount: number;
}) {
  const [data, setData] = useState<MailCampaigns | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{
    id: number;
    sent: number;
    failed: number;
    total: number;
  } | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [errorsFor, setErrorsFor] = useState<number | null>(null);
  const [errorsBusy, setErrorsBusy] = useState(false);
  const [failures, setFailures] = useState<Record<number, MailCampaignFailure[]>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setData(await fetchMailCampaigns(code));
    } catch (error) {
      setLoadError(
        isCodeRefused(error)
          ? "That code is no longer accepted. Reload the page and enter it again."
          : messageOf(error)
      );
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    void load();
  }, [load]);

  function replaceCampaign(campaign: MailCampaign) {
    setData((previous) =>
      previous
        ? {
            ...previous,
            campaigns: previous.campaigns.some((item) => item.id === campaign.id)
              ? previous.campaigns.map((item) => (item.id === campaign.id ? campaign : item))
              : [campaign, ...previous.campaigns],
          }
        : previous
    );
  }

  async function runCampaign(id: number): Promise<MailCampaign | null> {
    let latest: MailCampaign | null = null;
    for (;;) {
      const result = await sendMailCampaignBatch(code, id);
      latest = result.campaign;
      replaceCampaign(latest);
      setProgress({ id, sent: latest.sent, failed: latest.failed, total: latest.total });
      if (result.done) break;
      if (result.batch.attempted === 0) {
        throw new Error(
          "No more emails could be sent. Some deliveries may be stuck in progress — check the Worker logs before trying again."
        );
      }
    }
    return latest;
  }

  async function refreshList() {
    try {
      setData(await fetchMailCampaigns(code));
    } catch {
      // The per-batch updates already reflect the server; keep them if the refresh fails.
    }
  }

  async function finish(latest: MailCampaign | null, clearComposer: boolean) {
    await refreshList();
    if (clearComposer) {
      setSubject("");
      setBody("");
    }
    if (!latest) return;
    if (latest.failed > 0) {
      setNotice({
        kind: "error",
        text: `Sent to ${latest.sent} of ${latest.total} founding members. ${latest.failed} could not be delivered — retry them below.`,
      });
    } else {
      const skipped =
        latest.unsubscribed > 0 ? ` (${latest.unsubscribed} unsubscribed before delivery)` : "";
      setNotice({ kind: "ok", text: `Sent to ${latest.sent} founding members${skipped}.` });
    }
  }

  async function startSending() {
    setBusy(true);
    setNotice(null);
    let created: MailCampaign | null = null;
    try {
      created = await createMailCampaign(code, {
        subject: subject.trim(),
        body: body.trim(),
      });
      replaceCampaign(created);
      setConfirming(false);
      if (created.total === 0) {
        setSubject("");
        setBody("");
        setNotice({ kind: "ok", text: "Nobody on the list is waiting for this update." });
        await refreshList();
        return;
      }
      setProgress({ id: created.id, sent: 0, failed: 0, total: created.total });
      const latest = await runCampaign(created.id);
      await finish(latest, true);
    } catch (error) {
      setNotice({ kind: "error", text: messageOf(error) });
      await refreshList();
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function resume(id: number) {
    setBusy(true);
    setNotice(null);
    try {
      setProgress({ id, sent: 0, failed: 0, total: 0 });
      const latest = await runCampaign(id);
      await finish(latest, false);
    } catch (error) {
      setNotice({ kind: "error", text: messageOf(error) });
      await refreshList();
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function retry(id: number) {
    setBusy(true);
    setNotice(null);
    try {
      replaceCampaign(await retryMailCampaign(code, id));
      setFailures((previous) => {
        const next = { ...previous };
        delete next[id];
        return next;
      });
      setErrorsFor(null);
      setProgress({ id, sent: 0, failed: 0, total: 0 });
      const latest = await runCampaign(id);
      await finish(latest, false);
    } catch (error) {
      setNotice({ kind: "error", text: messageOf(error) });
      await refreshList();
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function toggleFailures(id: number) {
    if (errorsFor === id) {
      setErrorsFor(null);
      return;
    }
    setErrorsFor(id);
    if (failures[id]) return;
    setErrorsBusy(true);
    try {
      const detail = await fetchMailCampaign(code, id);
      setFailures((previous) => ({ ...previous, [id]: detail.failures }));
    } catch (error) {
      setNotice({ kind: "error", text: messageOf(error) });
      setErrorsFor(null);
    } finally {
      setErrorsBusy(false);
    }
  }

  const trimmedSubject = subject.trim();
  const trimmedBody = body.trim();
  const canReview =
    data !== null &&
    data.configured &&
    !busy &&
    !confirming &&
    trimmedSubject.length > 0 &&
    trimmedBody.length > 0;
  const shownProgress = progress && progress.total > 0 ? progress : null;

  return (
    <section aria-label="Email founding members" className="card mt-6 p-4 md:p-5">
      <div className="flex items-start gap-3">
        <Mail aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-accent-deep" strokeWidth={1.75} />
        <div>
          <Heading level={2} className="text-ink">
            Email the founding members
          </Heading>
          <p className="mt-1 text-meta leading-relaxed text-ink-soft">
            Write an update once and send it to everyone on the list. Emails go out in batches,
            each one carries a one-click unsubscribe link, and anyone who unsubscribes is never
            emailed again.
          </p>
        </div>
      </div>

      {loadError ? (
        <div className="mt-4 rounded-card border border-punch-300 bg-punch-soft p-3 text-body text-punch-ink" role="alert">
          <p>{loadError}</p>
          <Button className="mt-2" type="button" variant="secondary" size="sm" icon={RotateCcw} onClick={() => void load()}>
            Try again
          </Button>
        </div>
      ) : loading && !data ? (
        <p className="mt-4 text-body text-ink-muted" role="status">
          Loading the email campaigns&hellip;
        </p>
      ) : data ? (
        <>
          {!data.configured ? (
            <p className="mt-4 rounded-card border border-rule bg-paper-raised p-3 text-meta leading-relaxed text-ink-soft" role="status">
              Sending is not switched on for this API deployment yet. The Worker still needs its
              email binding before an update can go out.
            </p>
          ) : null}

          <div className="mt-5">
            <label className="meta block" htmlFor="mail-subject">
              Subject
            </label>
            <input
              id="mail-subject"
              type="text"
              maxLength={SUBJECT_MAX}
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="Sources are now live on TheoCompass"
              className="field mt-1.5 w-full bg-paper-raised px-3 py-2 text-body text-ink placeholder:text-ink-muted"
              disabled={busy || confirming}
            />
            <label className="meta mt-4 block" htmlFor="mail-body">
              Message
            </label>
            <textarea
              id="mail-body"
              rows={10}
              maxLength={BODY_MAX}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder={"Hi friends,\n\nWe just shipped something big…"}
              className="field mt-1.5 w-full resize-y bg-paper-raised p-3 text-body text-ink placeholder:text-ink-muted"
              disabled={busy || confirming}
            />
            <div className="mt-2 flex items-baseline justify-between gap-4 text-meta text-ink-muted">
              <span>Plain text — blank lines become paragraphs. The unsubscribe footer is added for you.</span>
              <span className="num shrink-0">
                {body.length} / {BODY_MAX}
              </span>
            </div>
          </div>

          {notice ? (
            <p
              className={`mt-4 rounded-card border p-3 text-body ${
                notice.kind === "error"
                  ? "border-punch-300 bg-punch-soft text-punch-ink"
                  : "border-rule bg-paper-raised text-ink-soft"
              }`}
              role={notice.kind === "error" ? "alert" : "status"}
            >
              {notice.text}
            </p>
          ) : null}

          {confirming ? (
            <div className="mt-4 rounded-card border border-rule bg-paper-raised p-4" role="group" aria-label="Confirm sending">
              <p className="text-body font-medium text-ink">
                Send this to {memberCount} founding {memberCount === 1 ? "member" : "members"}?
              </p>
              <p className="mt-1 text-meta leading-relaxed text-ink-soft">
                From {data.from} · replies go to {data.replyTo}. Members who have already
                unsubscribed are skipped. Sent emails cannot be taken back.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" icon={Send} loading={busy} disabled={busy} onClick={() => void startSending()}>
                  {busy ? "Sending…" : "Send the update"}
                </Button>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              className="mt-4"
              type="button"
              icon={Send}
              disabled={!canReview}
              onClick={() => {
                setNotice(null);
                setConfirming(true);
              }}
            >
              Review &amp; send
            </Button>
          )}

          {shownProgress ? (
            <div className="mt-4 rounded-card border border-rule bg-paper-raised p-4" role="status" aria-live="polite">
              <div className="flex items-baseline justify-between gap-4 text-body text-ink">
                <span className="font-medium">Sending the update…</span>
                <span className="num text-meta text-ink-soft">
                  {shownProgress.sent + shownProgress.failed} of {shownProgress.total} handled
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-rule">
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-300"
                  style={{
                    width: `${Math.round(((shownProgress.sent + shownProgress.failed) / shownProgress.total) * 100)}%`,
                  }}
                />
              </div>
              <p className="mt-1 text-meta text-ink-muted">
                <span className="num">{shownProgress.sent}</span> sent ·{" "}
                <span className="num">{shownProgress.failed}</span> failed
              </p>
            </div>
          ) : null}

          {data.campaigns.length > 0 ? (
            <div className="mt-6 border-t border-rule pt-4">
              <h3 className="meta">Sent campaigns</h3>
              <ul className="mt-3 space-y-3">
                {data.campaigns.map((campaign) => {
                  const running = busy && progress?.id === campaign.id;
                  const share =
                    campaign.total > 0 ? Math.round((campaign.sent / campaign.total) * 100) : 100;
                  const expanded = errorsFor === campaign.id;
                  return (
                    <li key={campaign.id} className="rounded-card border border-rule bg-paper-raised p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-words text-body font-medium text-ink">{campaign.subject}</p>
                          <p className="mt-0.5 text-meta text-ink-muted">
                            {campaign.status === "completed" && campaign.failed === 0 && campaign.sending === 0
                              ? "Completed"
                              : "Started"}{" "}
                            {formatWhen(campaign.createdAt)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {campaign.pending > 0 ? (
                            <Button
                              type="button"
                              size="sm"
                              icon={Send}
                              loading={running}
                              disabled={busy || !data.configured}
                              onClick={() => void resume(campaign.id)}
                            >
                              {running ? "Sending…" : `Send remaining (${campaign.pending})`}
                            </Button>
                          ) : null}
                          {campaign.failed > 0 ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              icon={RotateCcw}
                              loading={running}
                              disabled={busy || !data.configured}
                              onClick={() => void retry(campaign.id)}
                            >
                              {running ? "Retrying…" : `Retry failed (${campaign.failed})`}
                            </Button>
                          ) : null}
                          {campaign.failed > 0 || campaign.sending > 0 ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              icon={expanded ? ChevronUp : ChevronDown}
                              disabled={running}
                              onClick={() => void toggleFailures(campaign.id)}
                              aria-expanded={expanded}
                            >
                              {campaign.failed > 0 ? `Errors (${campaign.failed})` : "Details"}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-rule">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
                      </div>
                      <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-meta text-ink-soft">
                        <Count label="Sent" value={campaign.sent} />
                        <Count label="Failed" value={campaign.failed} />
                        <Count label="Pending" value={campaign.pending} />
                        {campaign.sending > 0 ? <Count label="In progress" value={campaign.sending} /> : null}
                        {campaign.unsubscribed > 0 ? (
                          <Count label="Unsubscribed" value={campaign.unsubscribed} />
                        ) : null}
                        <Count label="Total" value={campaign.total} />
                      </dl>
                      {campaign.sending > 0 ? (
                        <p className="mt-2 text-meta leading-relaxed text-punch-ink">
                          {campaign.sending === 1
                            ? "1 delivery is"
                            : `${campaign.sending} deliveries are`}{" "}
                          marked as in progress. They are not resent automatically — check the
                          Worker logs before trying again.
                        </p>
                      ) : null}
                      {expanded ? (
                        <div className="mt-3 rounded-card border border-rule bg-paper p-3">
                          {errorsBusy && !failures[campaign.id] ? (
                            <p className="text-meta text-ink-muted" role="status">
                              Loading errors&hellip;
                            </p>
                          ) : (failures[campaign.id]?.length ?? 0) === 0 ? (
                            <p className="text-meta text-ink-muted">No failed deliveries are recorded.</p>
                          ) : (
                            <ul className="space-y-1 text-meta">
                              {(failures[campaign.id] ?? []).map((failure) => (
                                <li key={failure.email} className="break-words">
                                  <span className="font-medium text-ink">{failure.email}</span>
                                  <span className="text-ink-muted">
                                    {" "}
                                    — {failure.error ?? "Unknown error"} (attempt {failure.attempts})
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
