"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, usePathname, useRouter } from "../../../../../i18n/navigation";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ChevronDown, RotateCcw } from "lucide-react";
import { Button } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { forgetModCode, readModCode, rememberModCode } from "../../../../../lib/mod-code";
import { isCodeRefused } from "../../../../../lib/http";
import {
  fetchQuestions,
  type QuestionFilter,
  type QuestionList,
  type QuestionSummary,
} from "../_api";
import { AdminGate } from "../../denominations/_components/_AdminGate";
import { AdminPager } from "../../_components/_AdminPager";
import { SortHeader, type SortDir } from "../../_components/_SortHeader";
import {
  FilterChips,
  readFilter,
  writeFilter,
} from "../../_components/_TableFilters";
import { countLabel, modeCell, validationCell } from "./question-list-cells";
import { QuestionFilters } from "./question-list-filters";
import {
  FILTER_KEYS,
  FILTERS,
  PAGE_SIZE,
  TABLE_COLUMNS,
  chipsOf,
  parsePreset,
  parseSort,
  viewRows,
  type ColumnKey,
} from "./question-list-model";
const EMPTY_ROWS: QuestionSummary[] = [];
export function QuestionList() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filter = parsePreset(searchParams.get("filter"));
  const columnFilters = useMemo(
    () =>
      Object.fromEntries(
        FILTER_KEYS.map((key) => [key, readFilter(searchParams, key)]),
      ) as Record<ColumnKey, string>,
    [searchParams],
  );
  const sort = parseSort(readFilter(searchParams, "sort"));
  const dir: SortDir = readFilter(searchParams, "dir") === "desc" ? "desc" : "asc";
  const rawPage = Number.parseInt(readFilter(searchParams, "page"), 10);
  const [code, setCode] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [gateBusy, setGateBusy] = useState(false);
  const [list, setList] = useState<QuestionList | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const load = useCallback(async (adminCode: string, nextFilter: QuestionFilter) => {
    setLoading(true);
    setError(null);
    try {
      setList(await fetchQuestions(adminCode, nextFilter));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not load the questions.";
      if (isCodeRefused(caught)) {
        forgetModCode();
        setCode(null);
        setList(null);
        setGateBusy(false);
        setError(message);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
      setGateBusy(false);
    }
  }, []);
  useEffect(() => {
    setCode(readModCode());
    setBooting(false);
  }, []);
  useEffect(() => {
    if (code === null) return;
    void load(code, filter);
  }, [code, filter, load]);
  function unlock(nextCode: string) {
    setGateBusy(true);
    rememberModCode(nextCode);
    setCode(nextCode);
  }
  function lock() {
    forgetModCode();
    setCode(null);
    setList(null);
    setError(null);
  }
  function updateParams(next: URLSearchParams) {
    const query = next.toString();
    router.replace(query === "" ? pathname : `${pathname}?${query}`, { scroll: false });
  }
  function changeFilter(nextFilter: QuestionFilter) {
    const next = new URLSearchParams(searchParams.toString());
    if (nextFilter === "all") next.delete("filter");
    else next.set("filter", nextFilter);
    next.delete("page");
    updateParams(next);
  }
  function changeColumn(key: ColumnKey, value: string) {
    const next = writeFilter(searchParams, key, value);
    next.delete("page");
    updateParams(next);
  }
  function clearColumns() {
    const next = new URLSearchParams(searchParams.toString());
    for (const key of FILTER_KEYS) next.delete(key);
    next.delete("page");
    updateParams(next);
  }
  function changeSort(column: string) {
    const next = new URLSearchParams(searchParams.toString());
    if (next.get("sort") === column) {
      next.set("dir", dir === "asc" ? "desc" : "asc");
    } else {
      next.set("sort", column);
      next.delete("dir");
    }
    next.delete("page");
    updateParams(next);
  }
  function setPage(page: number) {
    const next = new URLSearchParams(searchParams.toString());
    if (page <= 1) next.delete("page");
    else next.set("page", String(page));
    updateParams(next);
  }
  const { visibleRows, sortedRows, page, pageRows } = useMemo(
    () => viewRows(list?.data ?? EMPTY_ROWS, columnFilters, sort, dir, rawPage),
    [list, columnFilters, sort, dir, rawPage],
  );
  const chips = chipsOf(columnFilters);
  const hasColumnFilters = chips.length > 0;
  const fromPath = `${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ""}`;
  if (booting) {
    return (
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-md px-5 py-12 md:py-16">
        <p className="meta">Unlocking&hellip;</p>
      </main>
    );
  }
  if (code === null) {
    return (
      <AdminGate
        title="Questions"
        lede="The question bank behind the quiz. Unlocking shows every question with a validation column that flags what needs fixing."
        onSubmit={unlock}
        busy={gateBusy}
        error={error}
      />
    );
  }
  return (
    <>
      <ModHeader unlocked onLock={lock} section="Questions" />
      <main id="main-content" tabIndex={-1} className="py-10 md:py-12">
        <Container width="page">
          <SectionIntro
            level={1}
            size="heading"
            eyebrow="Moderator"
            title="Questions"
            lede="Every row is validated as it loads. Filter any column, open a question, and come back to the same table."
          />

          <div role="group" aria-label="Filter questions" className="mt-5 flex flex-wrap gap-1.5">
            {FILTERS.map((option) => {
              const active = filter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  data-testid={"admin-question-filter-" + option.value}
                  onClick={() => changeFilter(option.value)}
                  className={`meta inline-flex min-h-[44px] items-center rounded-card border px-2.5 py-1 transition-colors ${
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
              data-testid="admin-refresh-questions"
              onClick={() => code !== null && void load(code, filter)}
              disabled={loading}
            >
              <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              {loading ? "Refreshing" : "Refresh"}
            </Button>
          </div>

          <button
            type="button"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((open) => !open)}
            className="mt-4 flex min-h-[44px] w-full items-center justify-between rounded-card border border-rule bg-paper-raised px-3 text-control font-medium text-ink md:hidden"
          >
            <span>
              Filters{hasColumnFilters ? ` (${chips.length})` : ""}
            </span>
            <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`} strokeWidth={1.75} />
          </button>
          <div className={filtersOpen ? "" : "hidden md:block"}>
            <QuestionFilters
              filters={columnFilters}
              categories={list?.categories}
              onChange={changeColumn}
            />
          </div>

          {(hasColumnFilters || list !== null) && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="meta">
                {list === null
                  ? "Loading\u2026"
                  : `Showing ${sortedRows.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}\u2013${Math.min(page * PAGE_SIZE, sortedRows.length)} of ${sortedRows.length}`}
              </p>
              <FilterChips chips={chips} onRemove={(key) => changeColumn(key as ColumnKey, "")} />
              {hasColumnFilters && (
                <Button variant="ghost" size="sm" onClick={clearColumns}>
                  Clear filters
                </Button>
              )}
            </div>
          )}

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
            <div className="well mt-6 p-8 text-center">
              <p className="text-body text-ink">No questions match this filter.</p>
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => changeFilter("all")}>
                Show every question
              </Button>
            </div>
          )}

          {list !== null && list.data.length > 0 && visibleRows.length === 0 && (
            <div className="well mt-6 p-8 text-center">
              <p className="text-body text-ink">No rows match these column filters.</p>
              <Button variant="secondary" size="sm" className="mt-3" onClick={clearColumns}>
                Clear filters
              </Button>
            </div>
          )}

          {pageRows.length > 0 && (
            <>
              <ul className="mt-4 space-y-2 md:hidden">
                {pageRows.map((row) => (
                  <li key={row.id} data-testid={"admin-question-card-" + row.id}>
                    <Link
                      href={`/admin/questions/${encodeURIComponent(row.id)}?from=${encodeURIComponent(fromPath)}`}
                      className="card lift flex min-h-[44px] items-start justify-between gap-3 p-3 shadow-plate hover:bg-paper"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-control font-medium leading-snug text-ink">
                          <span className="line-clamp-2 break-words">{row.full_text}</span>
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-ink-muted">
                          <span className="num">{row.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{row.category_code}</span>
                        </span>
                      </span>
                      {!row.validation.ok ? (
                        <span className="meta shrink-0 rounded-full border border-punch-ink/30 bg-punch-soft px-2 py-0.5 text-punch-ink">
                          {countLabel(row.validation.error_count, "error", "errors")}
                        </span>
                      ) : row.validation.warning_count > 0 ? (
                        <span className="meta shrink-0 rounded-full border border-rule px-2 py-0.5 text-ink-muted">
                          {countLabel(row.validation.warning_count, "warning", "warnings")}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>

              <div className="card mt-4 hidden overflow-x-auto shadow-plate md:block">
                <table className="w-full min-w-[60rem] border-collapse text-left">
                  <thead className="bg-paper-raised">
                    <tr>
                      {TABLE_COLUMNS.map((column) => (
                        <SortHeader
                          key={column.column}
                          label={column.label}
                          column={column.column}
                          sort={sort}
                          dir={dir}
                          onSort={changeSort}
                          align={column.align}
                        />
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((row) => (
                      <tr
                        key={row.id}
                        data-testid={"admin-question-row-" + row.id}
                        className="border-b border-rule last:border-b-0 hover:bg-muted-soft"
                      >
                        <td className="px-3 py-2.5">
                          <span className="num text-meta text-ink-muted">{row.id}</span>
                        </td>
                        <td className="px-3 py-2.5 text-meta text-ink-soft">{row.category_code}</td>
                        <td className="px-3 py-2.5">
                          <Link
                            href={`/admin/questions/${encodeURIComponent(row.id)}?from=${encodeURIComponent(fromPath)}`}
                            className="whitespace-normal break-words text-control font-medium text-ink underline-offset-2 hover:text-accent-deep hover:underline"
                          >
                            {row.full_text}
                          </Link>
                        </td>
                        <td className="num px-3 py-2.5 text-right text-meta text-ink-soft">
                          {row.priority_score ?? "\u2014"}
                        </td>
                        <td className="px-3 py-2.5">{modeCell(row)}</td>
                        <td className="num px-3 py-2.5 text-right text-meta text-ink-soft">
                          {row.option_count}
                        </td>
                        <td className="num px-3 py-2.5 text-meta text-ink-soft">
                          {row.scored_count} of {row.option_count} scored
                        </td>
                        <td className="px-3 py-2.5">{validationCell(row)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <AdminPager page={page} pageSize={PAGE_SIZE} total={sortedRows.length} onPage={setPage} />
            </>
          )}

          {loading && list === null && <p className="meta mt-6">Loading&hellip;</p>}

          <p className="mt-6 text-meta leading-snug text-ink-muted">
            The API returns at most 200 rows per request; the presets narrow the request and
            the column filters narrow the loaded rows. &ldquo;Needs scoring&rdquo; means an
            option with an incomplete or missing 12-axis vector.
          </p>
        </Container>
      </main>
    </>
  );
}
