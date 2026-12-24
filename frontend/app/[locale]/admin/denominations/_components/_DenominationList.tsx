"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "../../../../../i18n/navigation";
import { useSearchParams } from "next/navigation";
import { AlertTriangle } from "lucide-react";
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
import { FilterChips, readFilter, writeFilter } from "../../_components/_TableFilters";
import {
  ColumnKey,
  FILTER_KEYS,
  PAGE_SIZE,
  chipsOf,
  compareRows,
  familiesOf,
  matchesColumnFilters,
  parsePreset,
} from "./_denominationListModel";
import {
  DenominationColumnFilters,
  DenominationPresetBar,
} from "./_DenominationListFilters";
import { DenominationRows } from "./_DenominationListRows";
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
  const dir = readFilter(searchParams, "dir") === "desc" ? "desc" : "asc";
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
  const families = useMemo(() => familiesOf(list?.data ?? []), [list]);
  const visibleRows = useMemo(
    () => (list?.data ?? []).filter((row) => matchesColumnFilters(row, columnFilters)),
    [list, columnFilters],
  );
  const sortedRows = useMemo(
    () => [...visibleRows].sort((a, b) => compareRows(a, b, sort, dir)),
    [visibleRows, sort, dir],
  );
  const pageCount = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number.isFinite(rawPage) ? rawPage : 1), pageCount);
  const pageRows: DenominationSummary[] = sortedRows.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE,
  );
  const hasColumnFilters = FILTER_KEYS.some((key) => columnFilters[key] !== "");
  const chips = chipsOf(columnFilters);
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

          <DenominationPresetBar
            filter={filter}
            filtersOpen={filtersOpen}
            hasColumnFilters={hasColumnFilters}
            filterCount={chips.length}
            loading={loading}
            onFilterChange={changeFilter}
            onRefresh={() => code !== null && void load(code, filter)}
            onToggleFilters={() => setFiltersOpen((open) => !open)}
          />

          <DenominationColumnFilters
            filtersOpen={filtersOpen}
            columnFilters={columnFilters}
            families={families}
            onChange={changeColumn}
          />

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
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                strokeWidth={1.75}
              />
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

          <DenominationRows
            pageRows={pageRows}
            fromPath={fromPath}
            sort={sort}
            dir={dir}
            page={page}
            total={sortedRows.length}
            onSort={changeSort}
            onPage={setPage}
          />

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
