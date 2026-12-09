"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { forgetModCode, readModCode, rememberModCode } from "../../../../lib/mod-code";
import {
  CODE_REFUSED,
  fetchDenominations,
  type DenominationFilter,
  type DenominationList,
  type DenominationSummary,
} from "../_api";
import { AdminGate } from "./_AdminGate";

/**
 * The denomination index: one row per record, with the validation column the
 * worker computes from shared/rules on load.
 *
 * The page never validates anything itself — it renders what the worker
 * returned — so the list, the editor and the CSV validator cannot disagree
 * about whether a record is clean. The list is capped at 250 rows by the API;
 * the filters are the way to narrow 230+ records down to the ones that need
 * work during the expansion.
 */

const FILTERS: Array<{ value: DenominationFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "errors", label: "Errors" },
  { value: "missing_quick", label: "Missing quick" },
];

function validationCell(row: DenominationSummary) {
  if (row.validation.ok) {
    return <span className="text-meta text-ink-muted">ok</span>;
  }
  return (
    <span
      className="num text-meta font-semibold text-punch-ink"
      title={row.validation.first_error ?? undefined}
    >
      {row.validation.error_count} {row.validation.error_count === 1 ? "error" : "errors"}
    </span>
  );
}

export function DenominationList() {
  const [code, setCode] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [gateBusy, setGateBusy] = useState(false);
  const [list, setList] = useState<DenominationList | null>(null);
  const [filter, setFilter] = useState<DenominationFilter>("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (adminCode: string, nextFilter: DenominationFilter) => {
    setLoading(true);
    setError(null);
    try {
      setList(await fetchDenominations(adminCode, nextFilter));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not load the denominations.";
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

  function changeFilter(nextFilter: DenominationFilter) {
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
        title="Denominations"
        lede="The record index behind the quiz. Unlocking shows every denomination with a validation column computed by the same rules the CSV validator runs."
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
            title="Denominations"
            lede="Every row is validated by shared/rules before it is rendered. Errors point at the record that needs work; the counts say how far its quick answers have got."
            trailing={list === null ? undefined : `${list.total} shown`}
          />

          <div role="group" aria-label="Filter denominations" className="mt-5 flex flex-wrap gap-1.5">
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
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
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
            <p className="mt-6 text-body text-ink-muted">No denominations match this filter.</p>
          )}

          {list !== null && list.data.length > 0 && (
            <div className="card mt-5 overflow-x-auto p-0">
              <table className="w-full min-w-[46rem] border-collapse text-left">
                <thead>
                  <tr className="border-b border-rule">
                    <th scope="col" className="meta px-4 py-2.5 font-normal">
                      Id
                    </th>
                    <th scope="col" className="meta px-4 py-2.5 font-normal">
                      Name
                    </th>
                    <th scope="col" className="meta px-4 py-2.5 font-normal">
                      Family
                    </th>
                    <th scope="col" className="meta px-4 py-2.5 text-right font-normal">
                      Active
                    </th>
                    <th scope="col" className="meta px-4 py-2.5 text-right font-normal">
                      Answers
                    </th>
                    <th scope="col" className="meta px-4 py-2.5 text-right font-normal">
                      Quick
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
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/admin/denominations/${encodeURIComponent(row.id)}`}
                          className="text-control font-medium text-ink underline-offset-2 hover:text-accent-deep hover:underline"
                        >
                          {row.name === "" ? row.id : row.name}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-meta text-ink-soft">{row.family}</td>
                      <td className="num px-4 py-2.5 text-right text-meta text-ink-soft">
                        {row.is_active ? "yes" : "no"}
                      </td>
                      <td className="num px-4 py-2.5 text-right text-meta text-ink-soft">
                        {row.answer_count}
                      </td>
                      <td className="num px-4 py-2.5 text-right text-meta text-ink-soft">
                        {row.quick_answered}/{row.quick_total}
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
            The API returns at most 250 rows per request and filters run server-side, so the
            errors and missing-quick views stay cheap while the record count grows.
          </p>
        </Container>
      </main>
    </>
  );
}
