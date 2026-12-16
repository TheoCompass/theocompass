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
import { CODE_REFUSED_MESSAGE, isCodeRefused } from "../../../../../lib/http";
import {
  fetchDenominations,
  type DenominationFilter,
  type DenominationList,
  type DenominationSummary,
} from "../_api";
import { AdminGate } from "./_AdminGate";
import { AdminPager } from "../../_components/_AdminPager";
import { SortHeader, type SortDir } from "../../_components/_SortHeader";
import {
  FilterBar,
  FilterChips,
  FilterInput,
  FilterSelect,
  readFilter,
  writeFilter,
} from "../../_components/_TableFilters";

/**
 * The denomination index: one row per record, with the validation column the
 * worker computes from shared/rules on load.
 *
 * The page never validates anything itself -- it renders what the worker
 * returned -- so the list, the editor and the CSV validator cannot disagree
 * about whether a record is clean. The list is capped at 250 rows by the API;
 * the filters are the way to narrow 230+ records down to the ones that need
 * work during the expansion.
 */

const PAGE_SIZE = 20;

const FILTERS: Array<{ value: DenominationFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "errors", label: "Errors" },
  { value: "missing_quick", label: "Missing quick" },
];

const FILTER_KEYS = [
  "did",
  "name",
  "family",
  "active",
  "answers",
  "quick",
  "validation",
] as const;

type ColumnKey = (typeof FILTER_KEYS)[number];

const CHIP_LABELS: Record<ColumnKey, string> = {
  did: "Id",
  name: "Name",
  family: "Family",
  active: "Active",
  answers: "Answers",
  quick: "Quick",
  validation: "Validation",
};

const CHIP_VALUES: Partial<Record<ColumnKey, Record<string, string>>> = {
  active: { active: "Active", historic: "Historic" },
  answers: { none: "None", some: "1 or more" },
  quick: { complete: "Complete", incomplete: "Incomplete", none: "None answered" },
  validation: { errors: "Errors", clean: "Clean" },
};

function parsePreset(value: string | null): DenominationFilter {
  return FILTERS.some((option) => option.value === value)
    ? (value as DenominationFilter)
    : "all";
}

function matchesColumnFilters(row: DenominationSummary, filters: Record<ColumnKey, string>) {
  const id = filters.did.toLowerCase();
  if (id !== "" && !row.id.toLowerCase().includes(id)) return false;

  const name = filters.name.toLowerCase();
  if (name !== "" && !row.name.toLowerCase().includes(name)) return false;

  if (filters.family !== "" && row.family !== filters.family) return false;

  if (filters.active === "active" && !row.is_active) return false;
  if (filters.active === "historic" && row.is_active) return false;

  if (filters.answers === "none" && row.answer_count !== 0) return false;
  if (filters.answers === "some" && row.answer_count === 0) return false;

  if (filters.quick === "complete" && row.quick_answered < row.quick_total) return false;
  if (
    filters.quick === "incomplete" &&
    !(row.quick_total > 0 && row.quick_answered > 0 && row.quick_answered < row.quick_total)
  ) {
    return false;
  }
  if (filters.quick === "none" && row.quick_answered !== 0) return false;

  if (filters.validation === "errors" && row.validation.error_count === 0) return false;
  if (filters.validation === "clean" && row.validation.error_count > 0) return false;

  return true;
}

function validationCell(row: DenominationSummary) {
  if (row.validation.ok) {
    return (
      <span className="text-meta text-ink-muted" data-testid={"admin-denomination-validation-" + row.id}>
        ok
      </span>
    );
  }
  return (
    <span
      className="block max-w-[20rem]"
      data-testid={"admin-denomination-validation-" + row.id}
    >
      <span className="num text-meta font-semibold text-punch-ink">
        {row.validation.error_count} {row.validation.error_count === 1 ? "error" : "errors"}
      </span>
      {row.validation.first_error !== null && (
        <span
          className="mt-1 block whitespace-normal break-words text-meta leading-snug text-ink-muted"
          data-testid={"admin-denomination-first-error-" + row.id}
        >
          {row.validation.first_error}
        </span>
      )}
    </span>
  );
}

function sortValue(row: DenominationSummary, key: ColumnKey): string | number {
  switch (key) {
    case "did":
      return row.id;
    case "name":
      return row.name === "" ? row.id : row.name;
    case "family":
      return row.family;
    case "active":
      return row.is_active ? 1 : 0;
    case "answers":
      return row.answer_count;
    case "quick":
      return row.quick_total === 0 ? -1 : row.quick_answered / row.quick_total;
    case "validation":
      return row.validation.error_count;
  }
}

function compareRows(a: DenominationSummary, b: DenominationSummary, key: ColumnKey, dir: SortDir) {
  const left = sortValue(a, key);
  const right = sortValue(b, key);

  if (typeof left === "number" && typeof right === "number") {
    if (left === right) return a.id.localeCompare(b.id);
    return dir === "asc" ? left - right : right - left;
  }

  const leftText = String(left);
  const rightText = String(right);
  if (leftText === "" && rightText !== "") return 1;
  if (rightText === "" && leftText !== "") return -1;
  if (leftText !== rightText) {
    const compared = leftText.localeCompare(rightText, undefined, {
      numeric: true,
      sensitivity: "base",
    });
    if (compared !== 0) return dir === "asc" ? compared : -compared;
  }
  return a.id.localeCompare(b.id);
}

export function DenominationList() {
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
  const rawSort = readFilter(searchParams, "sort");
  const sort: ColumnKey = FILTER_KEYS.includes(rawSort as ColumnKey)
    ? (rawSort as ColumnKey)
    : "name";
  const dir: SortDir = readFilter(searchParams, "dir") === "desc" ? "desc" : "asc";
  const rawPage = Number.parseInt(readFilter(searchParams, "page"), 10);

  const [code, setCode] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [gateBusy, setGateBusy] = useState(false);
  const [list, setList] = useState<DenominationList | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const load = useCallback(async (adminCode: string, nextFilter: DenominationFilter) => {
    setLoading(true);
    setError(null);
    try {
      setList(await fetchDenominations(adminCode, nextFilter));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not load the denominations.";
      if (isCodeRefused(caught)) {
        forgetModCode();
        setCode(null);
        setList(null);
        setGateBusy(false);
        setError(CODE_REFUSED_MESSAGE);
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

  function changeFilter(nextFilter: DenominationFilter) {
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

  const families = useMemo(
    () =>
      Array.from(new Set((list?.data ?? []).map((row) => row.family).filter(Boolean))).sort(
        (a, b) => a.localeCompare(b),
      ),
    [list],
  );
  const visibleRows = useMemo(
    () =>
      (list?.data ?? []).filter((row) => matchesColumnFilters(row, columnFilters)),
    [list, columnFilters],
  );
  const sortedRows = useMemo(
    () => [...visibleRows].sort((a, b) => compareRows(a, b, sort, dir)),
    [visibleRows, sort, dir],
  );
  const pageCount = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number.isFinite(rawPage) ? rawPage : 1), pageCount);
  const pageRows = sortedRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const hasColumnFilters = FILTER_KEYS.some((key) => columnFilters[key] !== "");
  const chips = FILTER_KEYS.filter((key) => columnFilters[key] !== "").map((key) => ({
    key,
    label: CHIP_LABELS[key],
    value: CHIP_VALUES[key]?.[columnFilters[key]] ?? columnFilters[key],
  }));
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
        title="Denominations"
        lede="The record index behind the quiz. Unlocking shows every denomination with a validation column that flags what needs fixing."
        onSubmit={unlock}
        busy={gateBusy}
        error={error}
      />
    );
  }

  return (
    <>
      <ModHeader unlocked onLock={lock} section="Denominations" />
      <main id="main-content" tabIndex={-1} className="py-10 md:py-12">
        <Container width="page">
          <SectionIntro
            level={1}
            size="heading"
            eyebrow="Moderator"
            title="Denominations"
            lede="Every row is validated as it loads. Filter any column, open a record, and come back to the same table."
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
              className="ml-auto"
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
            <span>Filters{hasColumnFilters ? ` (${chips.length})` : ""}</span>
            <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`} strokeWidth={1.75} />
          </button>
          <div className={filtersOpen ? "" : "hidden md:block"}>
          <FilterBar>
            <FilterInput
              label="Id contains"
              value={columnFilters.did}
              onChange={(value) => changeColumn("did", value)}
            />
            <FilterInput
              label="Name contains"
              value={columnFilters.name}
              onChange={(value) => changeColumn("name", value)}
            />
            <FilterSelect
              label="Family"
              value={columnFilters.family}
              onChange={(value) => changeColumn("family", value)}
              options={[
                { value: "", label: "Any" },
                ...families.map((family) => ({ value: family, label: family })),
              ]}
            />
            <FilterSelect
              label="Active"
              value={columnFilters.active}
              onChange={(value) => changeColumn("active", value)}
              options={[
                { value: "", label: "Any" },
                { value: "active", label: "Active" },
                { value: "historic", label: "Historic" },
              ]}
            />
            <FilterSelect
              label="Answers"
              value={columnFilters.answers}
              onChange={(value) => changeColumn("answers", value)}
              options={[
                { value: "", label: "Any" },
                { value: "none", label: "None" },
                { value: "some", label: "1 or more" },
              ]}
            />
            <FilterSelect
              label="Quick coverage"
              value={columnFilters.quick}
              onChange={(value) => changeColumn("quick", value)}
              options={[
                { value: "", label: "Any" },
                { value: "complete", label: "Complete" },
                { value: "incomplete", label: "Incomplete" },
                { value: "none", label: "None answered" },
              ]}
            />
            <FilterSelect
              label="Validation"
              value={columnFilters.validation}
              onChange={(value) => changeColumn("validation", value)}
              options={[
                { value: "", label: "Any" },
                { value: "errors", label: "Errors" },
                { value: "clean", label: "Clean" },
              ]}
            />
          </FilterBar>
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
              <p className="text-body text-ink">No denominations match this filter.</p>
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => changeFilter("all")}>
                Show every record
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
                  <li key={row.id}>
                    <Link
                      href={`/admin/denominations/${encodeURIComponent(row.id)}?from=${encodeURIComponent(fromPath)}`}
                      className="card lift flex min-h-[44px] items-start justify-between gap-3 p-3 shadow-plate hover:bg-paper"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-control font-medium leading-snug text-ink">
                          <span className="line-clamp-2 break-words">{row.name === "" ? row.id : row.name}</span>
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-ink-muted">
                          <span className="num">{row.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{row.family}</span>
                        </span>
                      </span>
                      {!row.validation.ok ? (
                        <span className="meta shrink-0 rounded-full border border-punch-ink/30 bg-punch-soft px-2 py-0.5 text-punch-ink">
                          {row.validation.error_count} {row.validation.error_count === 1 ? "error" : "errors"}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>

              <div className="card mt-4 hidden max-h-[70vh] overflow-auto shadow-plate md:block">
                <table className="w-full min-w-[46rem] border-collapse text-left">
                  <thead className="sticky top-0 z-20 bg-paper-raised">
                    <tr>
                      <SortHeader label="Id" column="did" sort={sort} dir={dir} onSort={changeSort} />
                      <SortHeader label="Name" column="name" sort={sort} dir={dir} onSort={changeSort} />
                      <SortHeader label="Family" column="family" sort={sort} dir={dir} onSort={changeSort} />
                      <SortHeader label="Active" column="active" sort={sort} dir={dir} onSort={changeSort} align="right" />
                      <SortHeader label="Answers" column="answers" sort={sort} dir={dir} onSort={changeSort} align="right" />
                      <SortHeader label="Quick" column="quick" sort={sort} dir={dir} onSort={changeSort} align="right" />
                      <SortHeader label="Validation" column="validation" sort={sort} dir={dir} onSort={changeSort} />
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((row) => (
                      <tr key={row.id} className="border-b border-rule last:border-b-0 hover:bg-muted-soft">
                        <td className="px-3 py-2.5">
                          <span className="num text-meta text-ink-muted">{row.id}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          <Link
                            href={`/admin/denominations/${encodeURIComponent(row.id)}?from=${encodeURIComponent(fromPath)}`}
                            className="text-control font-medium text-ink underline-offset-2 hover:text-accent-deep hover:underline"
                          >
                            {row.name === "" ? row.id : row.name}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 text-meta text-ink-soft">{row.family}</td>
                        <td className="num px-3 py-2.5 text-right text-meta text-ink-soft">
                          {row.is_active ? "yes" : "no"}
                        </td>
                        <td className="num px-3 py-2.5 text-right text-meta text-ink-soft">
                          {row.answer_count}
                        </td>
                        <td className="num px-3 py-2.5 text-right text-meta text-ink-soft">
                          {row.quick_answered}/{row.quick_total}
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
            The API returns at most 250 rows per request; the presets narrow the request and
            the column filters narrow the loaded rows. Filter, sort and page keys live in the
            URL, so opening a record and coming back restores the same table.
          </p>
        </Container>
      </main>
    </>
  );
}
