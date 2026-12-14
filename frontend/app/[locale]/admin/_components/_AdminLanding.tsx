"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Church,
  CircleHelp,
  LayoutGrid,
  ListChecks,
  Lock,
  Plus,
  ShieldAlert,
} from "lucide-react";
import { Button } from "../../_components/_Button";
import { Container } from "../../_components/_Container";
import { Heading, SectionIntro } from "../../_components/_Heading";
import { ModHeader } from "../../mod/feedback/_components/_ModHeader";
import { forgetModCode, readModCode, rememberModCode } from "../../../../lib/mod-code";
import { unlockRoadmap } from "../../../../lib/api";
import {
  CODE_REFUSED,
  fetchQuestions,
  type QuestionList,
} from "../questions/_api";
import {
  fetchDenominations,
  type DenominationList,
} from "../denominations/_api";

/**
 * The front door to the moderator surfaces, and the overview behind it.
 *
 * The gate is the only place that names every destination and checks the code
 * against the worker before storing it (`POST /api/roadmap/unlock` is the one
 * endpoint that validates without returning data). Once the code is open the
 * page stays here instead of redirecting: the first thing a moderator needs is
 * how much work is waiting, not a table.
 */

const DESTINATIONS = [
  {
    href: "/admin/denominations",
    title: "Denominations",
    body: "The record index: every tradition, its quick-answer coverage, and the validation column the worker computes.",
    Icon: Church,
  },
  {
    href: "/admin/denominations/matrix",
    title: "Denomination matrix",
    body: "The same records as a grid, for comparing families and coverage across the whole set at once.",
    Icon: LayoutGrid,
  },
  {
    href: "/admin/questions",
    title: "Questions",
    body: "The question bank: every question in the three quiz lengths, its options and the scoring behind them.",
    Icon: ListChecks,
  },
  {
    href: "/admin/questions/new",
    title: "New question",
    body: "Add a question to the bank and score it against the traditions before it reaches a reader.",
    Icon: Plus,
  },
] as const;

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

export function AdminLanding() {
  const [code, setCode] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [candidate, setCandidate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<QuestionList | null>(null);
  const [denominations, setDenominations] = useState<DenominationList | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // The stored code is read after mount: a server render has no sessionStorage,
  // and rendering the gate first would flash it at an already-unlocked reader.
  useEffect(() => {
    setCode(readModCode());
    setBooting(false);
  }, []);

  useEffect(() => {
    if (code === null) return;
    let cancelled = false;
    setLoadingOverview(true);
    setOverviewError(null);

    Promise.all([
      fetchQuestions(code, "all"),
      fetchDenominations(code, "all"),
    ])
      .then(([nextQuestions, nextDenominations]) => {
        if (cancelled) return;
        setQuestions(nextQuestions);
        setDenominations(nextDenominations);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        const message = caught instanceof Error ? caught.message : "Could not reach the API.";
        if (message === CODE_REFUSED) {
          forgetModCode();
          setCode(null);
          setQuestions(null);
          setDenominations(null);
          setError(CODE_REFUSED);
        } else {
          setOverviewError(message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingOverview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [code]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = candidate.trim();
    if (trimmed === "" || busy) return;

    setBusy(true);
    setError(null);
    try {
      const accepted = await unlockRoadmap(trimmed);
      if (!accepted) {
        setError("That code was not accepted.");
        setBusy(false);
        return;
      }
      rememberModCode(trimmed);
      setCandidate("");
      setBusy(false);
      setCode(trimmed);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not reach the API.");
      setBusy(false);
    }
  }

  function lock() {
    forgetModCode();
    setCode(null);
    setQuestions(null);
    setDenominations(null);
    setOverviewError(null);
  }

  if (booting) {
    return (
      <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
        <Container as="main" id="main-content" width="reading" className="flex-1 pb-16 pt-8 md:pt-10">
          <p className="meta">Checking&hellip;</p>
        </Container>
      </div>
    );
  }

  if (code === null) {
    return (
      <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
        <Container as="main" id="main-content" width="reading" className="flex-1 pb-16 pt-8 md:pt-10">
          <SectionIntro
            level={1}
            size="heading"
            eyebrow="Moderator"
            title="The moderator's desk"
            ledeClassName="max-w-[54ch]"
            lede="One code opens the record index, the question bank and the matrix behind the quiz. It lives in this tab only, and every surface behind it still checks it against the worker."
          />

          <div className="mt-6 max-w-md">
            <label className="meta block" htmlFor="moderator-code">
              Moderator code
            </label>
            <form className="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center" onSubmit={submit}>
              <input
                id="moderator-code"
                type="password"
                autoComplete="current-password"
                value={candidate}
                onChange={(event) => setCandidate(event.target.value)}
                className="field min-w-0 flex-1 bg-paper px-3 py-2 text-body text-ink"
              />
              <Button type="submit" size="sm" disabled={busy || candidate.trim() === ""}>
                <Lock aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                {busy ? "Checking" : "Unlock"}
              </Button>
            </form>

            {error !== null && (
              <p role="alert" className="mt-3 text-meta leading-snug font-medium text-punch-ink">
                {error}
              </p>
            )}

            {process.env.NODE_ENV === "development" && (
              <p className="mt-4 text-meta leading-snug text-ink-muted">
                Local dev: the worker falls back to <code className="text-ink">mod</code> when{" "}
                <code className="text-ink">ADMIN_CODE</code> is unset.
              </p>
            )}

            <p className="mt-6 text-meta">
              <Link
                href="/"
                className="text-ink-muted underline decoration-rule-strong underline-offset-2 transition-colors hover:text-ink"
              >
                Back to TheoCompass
              </Link>
            </p>
          </div>
        </Container>
      </div>
    );
  }

  const loadedQuestions = questions?.data ?? [];
  const loadedDenominations = denominations?.data ?? [];
  const answerCount = loadedQuestions.reduce((sum, row) => sum + row.option_count, 0);
  const unscoredCount = loadedQuestions.filter((row) => row.needs_scoring).length;
  const questionErrorCount = loadedQuestions.filter(
    (row) => row.validation.error_count > 0,
  ).length;
  const denominationIssueCount = loadedDenominations.filter(
    (row) => row.validation.error_count > 0,
  ).length;
  const missingQuickCount = loadedDenominations.filter(
    (row) => row.quick_answered < row.quick_total,
  ).length;
  const noOptionsCount = loadedQuestions.filter((row) => row.option_count === 0).length;

  const queues = [
    {
      href: "/admin/questions?filter=needs-scoring",
      title: "Questions with missing vectors",
      reason: "incomplete or missing 12-axis vector",
      count: unscoredCount,
      Icon: ListChecks,
    },
    {
      href: "/admin/questions?filter=missing-options",
      title: "Questions without options",
      reason: "no answer vector to score",
      count: noOptionsCount,
      Icon: CircleHelp,
    },
    {
      href: "/admin/denominations?filter=missing_quick",
      title: "Denominations missing quick answers",
      reason: "quick coverage below the question count",
      count: missingQuickCount,
      Icon: Church,
    },
    {
      href: "/admin/denominations?filter=errors",
      title: "Record validation findings",
      reason: "errors in denomination records",
      count: denominationIssueCount,
      Icon: ShieldAlert,
    },
    {
      href: "/admin/questions?filter=errors",
      title: "Question validation findings",
      reason: "errors in the question bank",
      count: questionErrorCount,
      Icon: AlertTriangle,
    },
  ] as const;

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <ModHeader unlocked onLock={lock} section="Overview" width="page" />
      <Container as="main" id="main-content" width="page" className="flex-1 pb-16 pt-8 md:pt-10">
        <SectionIntro
          level={1}
          size="heading"
          eyebrow="Moderator"
          title="Overview"
          ledeClassName="max-w-[58ch]"
          lede="What is waiting in the bank and the record index. The counts below cover every loaded row; open a queue to work the list with its filters already set."
        />

        {overviewError !== null && (
          <p role="alert" className="mt-4 inline-flex items-center gap-2 rounded-card border border-punch-ink/30 px-3 py-2 text-meta font-medium text-punch-ink">
            {overviewError} The destinations below still work.
          </p>
        )}

        <div className="card mt-6 grid grid-cols-2 gap-px overflow-hidden bg-rule shadow-plate sm:grid-cols-3 xl:grid-cols-6">
          <Stat
            label="Traditions"
            value={denominations?.total ?? 0}
            qualifier="records in the index"
          />
          <Stat
            label="Active"
            value={loadedDenominations.filter((row) => row.is_active).length}
            qualifier="live in the quiz"
          />
          <Stat label="Questions" value={questions?.total ?? 0} qualifier="in the bank" />
          <Stat label="Answers" value={answerCount} qualifier="options across them" />
          <Stat
            label="Missing scoring"
            value={unscoredCount}
            qualifier="questions with an incomplete vector"
          />
          <Stat
            label="Validation"
            value={questionErrorCount + denominationIssueCount}
            qualifier={`${denominationIssueCount} records · ${questionErrorCount} questions`}
          />
        </div>

        <div className="mt-8 grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div>
            <Heading level={2} size="sub">
              Work queues
            </Heading>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {queues.map((queue) => (
                <Link
                  key={queue.href}
                  href={queue.href}
                  className="card lift flex h-full flex-col gap-3 p-4 shadow-plate hover:bg-paper"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="well flex h-8 w-8 items-center justify-center text-ink-soft">
                      <queue.Icon aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                    <span className="num font-display text-heading font-semibold text-ink">
                      {queue.count}
                    </span>
                  </div>
                  <div>
                    <p className="text-control font-medium text-ink">{queue.title}</p>
                    <p className="meta mt-0.5 leading-snug">{queue.reason}</p>
                  </div>
                  <span className="meta mt-auto inline-flex items-center gap-1 font-medium text-cerulean-900">
                    Review
                    <ArrowRight aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </span>
                </Link>
              ))}
            </div>
          </div>

          <aside>
            <div className="card overflow-hidden shadow-plate">
              <p className="meta border-b border-rule px-4 py-3">Go to</p>
              <ul className="divide-y divide-rule">
                {DESTINATIONS.map((destination) => (
                  <li key={destination.href}>
                    <Link
                      href={destination.href}
                      className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted-soft"
                    >
                      <destination.Icon
                        aria-hidden
                        className="h-4 w-4 shrink-0 text-ink-muted"
                        strokeWidth={1.75}
                      />
                      <span className="min-w-0 flex-1 text-control text-ink-soft group-hover:text-ink">
                        {destination.title}
                      </span>
                      <ArrowRight
                        aria-hidden
                        className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                        strokeWidth={1.75}
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>

        {loadingOverview && questions === null && <p className="meta mt-6">Loading counts&hellip;</p>}
      </Container>
    </div>
  );
}
