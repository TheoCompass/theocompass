"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Plus, RotateCcw } from "lucide-react";
import { Button, ButtonLink } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { forgetModCode, readModCode, rememberModCode } from "../../../../lib/mod-code";
import {
  CODE_REFUSED,
  fetchQuestions,
  type QuestionFilter,
  type QuestionList,
  type QuestionSummary,
} from "../_api";
import { AdminGate } from "../../denominations/_components/_AdminGate";

/**
 * The question index: one row per question, with the validation column the
 * worker computes from shared/rules on load.
 *
 * The filters are the slice 2 work queues: `needs-scoring` is the slice 3
 * backlog (an option whose 12 axes are all still 0) and `missing-options`
 * finds a question that cannot be a choice yet. Sorting happens server-side by
 * category then quick display order, so the editor and the CSV export agree on
 * the order. The API caps the list at 200 rows; the filters narrow it.
 */

const FILTERS: Array<{ value: QuestionFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "quick", label: "Quick" },
  { value: "standard", label: "Standard" },
  { value: "deep", label: "Deep" },
  { value: "needs-scoring", label: "Needs scoring" },
  { value: "missing-options", label: "Missing options" },
];

/** The full text as a link label, short enough to keep the row scannable. */
function questionPreview(text: string, limit = 72): string {
  const trimmed = text.trim();
  return trimmed.length > limit ? `${trimmed.slice(0, limit - 1)}…` : trimmed;
}

function validationCell(row: QuestionSummary) {
  if (!row.validation.ok) {
    return (
      <span
        className="num text-meta font-semibold text-punch-ink"
        title={row.validation.first_error ?? undefined}
      >
        {row.validation.error_count} {row.validation.error_count === 1 ? "error" : "errors"}
      </span>
    );
  }
  if (row.validation.warning_count > 0) {
    return (
      <span className="text-meta text-ink-muted" title={row.validation.first_warning ?? undefined}>
        {row.validation.warning_count}{" "}
        {row.validation.warning_count === 1 ? "warning" : "warnings"}
      </span>
    );
  }
  return <span className="text-meta text-ink-muted">ok</span>;
}

function modeCell(row: QuestionSummary) {
  const flags = [
    { key: "quick", letter: "Q", on: row.modes.quick },
    { key: "standard", letter: "S", on: row.modes.standard },
    { key: "deep", letter: "D", on: row.modes.deep },
  ];
  return (
    <span className="num text-meta">
      {flags.map((flag, index) => (
        <span key={flag.key}>
          {index > 0 && <span className="text-ink-muted"> </span>}
          <span
            className={flag.on ? "text-ink-soft" : "text-ink-muted"}
            title={`${flag.key} ${flag.on ? "included" : "excluded"}`}
          >
            {flag.on ? flag.letter : "–"}
          </span>
        </span>
      ))}
    </span>
  );
}

export function QuestionList() {
  const [code, setCode] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [gateBusy, setGateBusy] = useState(false);
  const [list, setList] = useState<QuestionList | null>(null);
  const [filter, setFilter] = useState<QuestionFilter>("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (adminCode: string, nextFilter: QuestionFilter) => {
    setLoading(true);
    setError(null);
    try {
      setList(await fetchQuestions(adminCode, nextFilter));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not load the questions.";
      if (message === CODE_REFUSED) {
        forgetModCode();
        setCode(null);
        setList(null);
        setGateBusy(false);
        setError(CODE_REFUSED);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const stored = readModCode();
    if (stored !== null) {
      setCode(stored);
      void load(stored, "all").finally(() => setBooting(false));
    } else {
      setBooting(false);
    }
  }, [load]);

  function unlock(nextCode: string) {
    setGateBusy(true);
    rememberModCode(nextCode);
    setCode(nextCode);
    void load(nextCode, "all").finally(() => setGateBusy(false));
  }

  function lock() {
    forgetModCode();
    setCode(null);
    setList(null);
    setError(null);
  }

  function changeFilter(nextFilter: QuestionFilter) {
    setFilter(nextFilter);
    if (code !== null) void load(code, nextFilter);
  }

  if (booting) {
    return (
      <main className="mx-auto w-full max-w-md px-5 py-12 md:py-16">
        <p className="meta">Unlocking&hellip;</p>
      </main>
    );
  }

  if (code === null) {
    return (
      <AdminGate
        title="Questions"
        lede="The question bank behind the quiz. Unlocking shows every question with the validation column computed by the same rules the CSV validator runs."
        onSubmit={unlock}
        busy={gateBusy}
        error={error}
      />
    );
  }

  return (
    <>
      <ModHeader unlocked onLock={lock} />
      <main className="py-10 md:py-12">
        <Container width="reading">
          <SectionIntro
            level={1}
            size="heading"
            eyebrow="Moderator"
            title="Questions"
            lede="Every row is validated by shared/rules before it is rendered. Scoring is edited in slice 3; this slice owns the text, the mode flags and the options."
            trailing={list === null ? undefined : `${list.total} shown`}
          />

          <div role="group" aria-label="Filter questions" className="mt-5 flex flex-wrap gap-1.5">
            {FILTERS.map((option) => {
              const active = filter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => changeFilter(option.value)}
                  className={`meta rounded-card border px-2.5 py-1 transition-colors ${
                    active
                      ? "border-cerulean-900 bg-cerulean-900 text-paper"
                      : "border-rule text-ink-soft hover:bg-muted-soft hover:text-ink"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
            <ButtonLink
              href="/admin/questions/new"
              variant="secondary"
              size="sm"
              icon={Plus}
              className="ml-auto"
            >
              New question
            </ButtonLink>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => code !== null && void load(code, filter)}
              disabled={loading}
            >
              <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              {loading ? "Refreshing" : "Refresh"}
            </Button>
          </div>

          {error !== null && (
            <p
              role="alert"
              className="mt-4 flex items-start gap-2 text-meta leading-snug font-medium text-punch-ink"
            >
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              {error}
            </p>
          )}

          {list !== null && list.data.length === 0 && !loading && (
            <p className="mt-6 text-body text-ink-muted">No questions match this filter.</p>
          )}

          {list !== null && list.data.length > 0 && (
            <div className="card mt-5 overflow-x-auto p-0">
              <table className="w-full min-w-[60rem] border-collapse text-left">
                <thead>
                  <tr className="border-b border-rule">
                    <th scope="col" className="meta px-4 py-2.5 font-normal">
                      Id
                    </th>
                    <th scope="col" className="meta px-4 py-2.5 font-normal">
                      Category
                    </th>
                    <th scope="col" className="meta px-4 py-2.5 font-normal">
                      Question
                    </th>
                    <th scope="col" className="meta px-4 py-2.5 text-right font-normal">
                      Priority
                    </th>
                    <th scope="col" className="meta px-4 py-2.5 font-normal">
                      Modes
                    </th>
                    <th scope="col" className="meta px-4 py-2.5 text-right font-normal">
                      Options
                    </th>
                    <th scope="col" className="meta px-4 py-2.5 font-normal">
                      Scoring
                    </th>
                    <th scope="col" className="meta px-4 py-2.5 font-normal">
                      Validation
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((row) => (
                    <tr key={row.id} className="border-b border-rule last:border-b-0 hover:bg-muted-soft">
                      <td className="px-4 py-2.5">
                        <span className="num text-meta text-ink-muted">{row.id}</span>
                      </td>
                      <td className="px-4 py-2.5 text-meta text-ink-soft">{row.category_code}</td>
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/admin/questions/${encodeURIComponent(row.id)}`}
                          title={row.full_text}
                          className="text-control font-medium text-ink underline-offset-2 hover:text-accent-deep hover:underline"
                        >
                          {questionPreview(row.full_text)}
                        </Link>
                      </td>
                      <td className="num px-4 py-2.5 text-right text-meta text-ink-soft">
                        {row.priority_score ?? "—"}
                      </td>
                      <td className="px-4 py-2.5">{modeCell(row)}</td>
                      <td className="num px-4 py-2.5 text-right text-meta text-ink-soft">
                        {row.option_count}
                      </td>
                      <td className="num px-4 py-2.5 text-meta text-ink-soft">
                        {row.scored_count} of {row.option_count} scored
                      </td>
                      <td className="px-4 py-2.5">{validationCell(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {loading && list === null && <p className="meta mt-6">Loading&hellip;</p>}

          <p className="mt-6 text-meta leading-snug text-ink-muted">
            The API returns at most 200 rows per request and filters run server-side.
            &ldquo;Needs scoring&rdquo; is the slice 3 work queue: an option whose 12 axes are
            all still 0.
          </p>
        </Container>
      </main>
    </>
  );
}
