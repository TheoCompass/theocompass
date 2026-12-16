"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import {
  fetchFoundingMembers,
  foundingMembersCsv,
  type FoundingMembersList,
  type FoundingMemberRow,
} from "../../../../../lib/api";
import { isCodeRefused } from "../../../../../lib/http";
import { D1_LIMIT_HEADING, d1LimitMessage, isD1LimitError } from "../../../../../lib/d1-limit";
import { forgetModCode, readModCode, rememberModCode } from "../../../../../lib/mod-code";
import { Button } from "../../../_components/_Button";
import { CodeGateField, CodeGateSubmit } from "../../../_components/_CodeGate";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "../../feedback/_components/_ModHeader";

/**
 * The moderator's view of the founding-member signup list.
 *
 * The public forms (`FoundingMembersCard`, on the home page and after a quiz
 * result) write one email per row through the Worker. This page reads the same
 * rows through the admin-gated GET, newest at the bottom, and offers the CSV
 * the Worker also serves at `?format=csv` -- built from the rows already on
 * screen so the download needs no second request. The code is the same tab-wide
 * moderator code the feedback queue and the roadmap use; nothing here edits or
 * deletes a signup.
 */

/** Matches the worker's `Content-Disposition` filename for `?format=csv`. */
const CSV_FILENAME = "theocompass-founding-members.csv";

/** UTC "YYYY-MM-DD HH:MM:SS" (SQLite's datetime('now')) -> the reader's local time. */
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

function sourceLabel(source: string): string {
  if (source === "home") return "Home page";
  if (source === "results") return "Results page";
  return source;
}

function localeLabel(locale: string | null): string {
  if (!locale) return "—";
  if (locale === "en") return "English";
  if (locale === "zh-Hans") return "简体中文";
  return locale;
}

function Stat({
  label,
  value,
  qualifier,
}: {
  label: string;
  value: number | string;
  qualifier: string;
}) {
  return (
    <div className="bg-paper-raised p-4">
      <p className="meta">{label}</p>
      <p className="num mt-1 font-display text-heading font-semibold text-ink">{value}</p>
      <p className="mt-1 text-meta leading-snug text-ink-muted">{qualifier}</p>
    </div>
  );
}

/**
 * The gate is the same recipe as the feedback queue's: one code field, the
 * header's typography, and the local-dev hint compiled out of production.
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
      <SectionIntro
        level={1}
        size="heading"
        eyebrow="Moderator"
        title="Founding members"
        lede="The emails people left to become founding members, oldest first, with the form they came from and the page language. Same code as the roadmap."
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
        This page is a speed bump, not authentication: the code keeps a stranger out of the list.
        It lasts for this tab, and the feedback queue and the roadmap accept the same one.
      </p>
    </main>
  );
}

export function FoundingMembersPage() {
  const [code, setCode] = useState<string | null>(null);
  const [list, setList] = useState<FoundingMembersList | null>(null);
  const [loading, setLoading] = useState(false);
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [error, setError] = useState<{ heading: string; message: string } | null>(null);
  const [query, setQuery] = useState("");

  const load = useCallback(async (activeCode: string) => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchFoundingMembers(activeCode);
      setList(next);
      setCode(activeCode);
      setGateError(null);
    } catch (err) {
      if (isCodeRefused(err)) {
        forgetModCode();
        setList(null);
        setCode(null);
        setGateError("That code is no longer accepted.");
        return;
      }
      // The API already turned a depleted allowance into a D1LimitError; saying
      // "could not load the list" would blame the wrong thing entirely.
      setError(
        isD1LimitError(err)
          ? { heading: D1_LIMIT_HEADING, message: d1LimitMessage(err) }
          : {
              heading: "Could not load the founding-member list",
              message:
                err instanceof Error ? err.message : "Could not load the founding-member list.",
            }
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // A stored code is taken at face value and tried once: the list request is
  // the check, so a bad code costs one 401 rather than an extra round trip.
  useEffect(() => {
    const stored = readModCode();
    if (stored) {
      setCode(stored);
      void load(stored);
    }
  }, [load]);

  const unlock = async (candidate: string) => {
    if (!candidate || gateBusy) return;
    setGateBusy(true);
    setGateError(null);
    try {
      const next = await fetchFoundingMembers(candidate);
      rememberModCode(candidate);
      setList(next);
      setError(null);
      setQuery("");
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
    setList(null);
    setError(null);
    setQuery("");
  };

  if (!code) {
    return (
      <div className="min-h-screen bg-paper">
        <ModHeader unlocked={false} />
        <Gate onSubmit={unlock} busy={gateBusy} error={gateError} />
      </div>
    );
  }

  const checking = loading && list === null;
  const members = list?.members ?? [];
  const homeCount = members.filter((member) => member.source === "home").length;
  const resultsCount = members.filter((member) => member.source === "results").length;
  const latest: FoundingMemberRow | null = members.length > 0 ? members[members.length - 1] : null;
  const needle = query.trim().toLowerCase();
  const shown = needle === "" ? members : members.filter((member) => member.email.toLowerCase().includes(needle));

  function downloadCsv() {
    if (!list || list.members.length === 0) return;
    const blob = new Blob([foundingMembersCsv(list.members)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = CSV_FILENAME;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen bg-paper">
      <ModHeader unlocked onLock={lock} />
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-5xl px-5 py-8 md:px-8 md:py-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <SectionIntro
            level={1}
            size="heading"
            eyebrow="Moderator"
            title="Founding members"
            ledeClassName="max-w-[58ch]"
            lede="Everyone who asked to become a founding member, oldest first. The email is the only thing they gave; the source and the language say which form they used."
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={Download}
              disabled={list === null || members.length === 0}
              onClick={downloadCsv}
            >
              Download CSV
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={RotateCcw}
              loading={loading}
              onClick={() => void load(code)}
            >
              Refresh
            </Button>
          </div>
        </div>

        {error ? (
          <div role="alert" className="card mt-6 p-4 md:p-5">
            <p className="text-body font-medium text-punch-ink">{error.heading}</p>
            <p className="mt-1 text-meta leading-relaxed text-ink-soft">{error.message}</p>
            <Button
              className="mt-3"
              variant="secondary"
              size="sm"
              icon={RotateCcw}
              onClick={() => void load(code)}
            >
              Try again
            </Button>
          </div>
        ) : checking ? (
          <p className="mt-6 text-body text-ink-muted" role="status">
            Loading the list&hellip;
          </p>
        ) : list ? (
          <>
            <section
              aria-label="Founding-member list summary"
              className="card mt-5 grid grid-cols-1 gap-px overflow-hidden bg-rule shadow-plate sm:grid-cols-3"
            >
              <Stat label="On the list" value={list.total} qualifier="emails left for the launch" />
              <Stat label="From the home page" value={homeCount} qualifier="main-page signup card" />
              <Stat label="From the results page" value={resultsCount} qualifier="results-page signup card" />
            </section>

            <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
              <div className="w-full sm:max-w-xs">
                <label className="meta block" htmlFor="founding-member-filter">
                  Filter by email
                </label>
                <input
                  id="founding-member-filter"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="name@example.com"
                  className="field mt-1.5 w-full bg-paper px-3 py-2 text-body text-ink"
                />
              </div>
              <p className="text-meta text-ink-muted" role="status" aria-live="polite">
                Showing <span className="num font-semibold text-ink-soft">{shown.length}</span> of{" "}
                <span className="num font-semibold text-ink-soft">{members.length}</span>
                {latest ? ` · latest ${formatWhen(latest.createdAt)}` : ""}
              </p>
            </div>

            {members.length === 0 ? (
              <p className="card mt-4 p-4 text-body text-ink-soft">
                Nobody has joined the list yet. Signups from the home page and the results page
                will show up here.
              </p>
            ) : shown.length === 0 ? (
              <p className="card mt-4 p-4 text-body text-ink-soft">
                No email matches “{query.trim()}”.
              </p>
            ) : (
              <div className="card mt-4 overflow-x-auto shadow-plate">
                <table className="w-full min-w-[40rem] border-collapse text-left">
                  <thead className="border-b border-rule bg-paper-raised">
                    <tr>
                      <th scope="col" className="meta px-4 py-3 font-medium">
                        Email
                      </th>
                      <th scope="col" className="meta px-4 py-3 font-medium">
                        Signed up
                      </th>
                      <th scope="col" className="meta px-4 py-3 font-medium">
                        Came from
                      </th>
                      <th scope="col" className="meta px-4 py-3 font-medium">
                        Language
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {shown.map((member) => (
                      <tr key={member.id}>
                        <td className="break-all px-4 py-3 text-body text-ink">{member.email}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-meta text-ink-soft">
                          {formatWhen(member.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-meta text-ink-soft">
                          {sourceLabel(member.source)}
                        </td>
                        <td className="px-4 py-3 text-meta text-ink-soft">
                          {localeLabel(member.locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="mt-4 text-meta leading-relaxed text-ink-muted">
              Times are shown in this computer&rsquo;s time zone. Signups are never joined to quiz
              results, and only the email address is kept for writing to people — export the CSV
              to bring the list into an email provider.
            </p>
          </>
        ) : null}
      </main>
    </div>
  );
}
