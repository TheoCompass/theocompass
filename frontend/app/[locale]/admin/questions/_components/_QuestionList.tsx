"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, usePathname, useRouter } from "../../../../../i18n/navigation";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, Plus, RotateCcw } from "lucide-react";
import { Button, ButtonLink } from "../../../_components/_Button";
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
  FilterBar,
  FilterChips,
  FilterInput,
  FilterSelect,
  readFilter,
  writeFilter,
} from "../../_components/_TableFilters";

/**
 * The question index: one row per question, with the validation column the
 * worker computes from shared/rules on load.
 *
 * The filters are the slice 2 work queues: `needs-scoring` is the slice 3
 * backlog (an option whose 12 axes are all still 0) and `missing-options`
 * finds a question that cannot be a choice yet. The API caps the list at 200
 * rows; the presets narrow the request and the column filters narrow the
 * loaded rows.
 */

const PAGE_SIZE = 50;

const FILTERS: Array<{ value: QuestionFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "quick", label: "Quick" },
  { value: "standard", label: "Standard" },
  { value: "deep", label: "Deep" },
  { value: "needs-scoring", label: "Needs scoring" },
  { value: "missing-options", label: "Missing options" },
  { value: "errors", label: "Errors" },
];

const FILTER_KEYS = [
  "qid",
  "q",
  "category",
  "priority",
  "modes",
  "options",
  "scoring",
  "validation",
] as const;

type ColumnKey = (typeof FILTER_KEYS)[number];

const CHIP_LABELS: Record<ColumnKey, string> = {
  qid: "Id",
  q: "Question",
  category: "Category",
  priority: "Priority",
  modes: "Modes",
  options: "Options",
  scoring: "Scoring",
  validation: "Validation",
};

const CHIP_VALUES: Partial<Record<ColumnKey, Record<string, string>>> = {
  modes: { quick: "Quick", standard: "Standard", deep: "Deep" },
  options: { none: "None", some: "1 or more" },
  scoring: { complete: "Complete", incomplete: "Incomplete", unscored: "Unscored" },
  validation: { errors: "Errors", warnings: "Warnings", clean: "Clean" },
};

function parsePreset(value: string | null): QuestionFilter {
  return FILTERS.some((option) => option.value === value)
    ? (value as QuestionFilter)
    : "all";
}

function matchesColumnFilters(row: QuestionSummary, filters: Record<ColumnKey, string>) {
  const id = filters.qid.toLowerCase();
  if (id !== "" && !row.id.toLowerCase().includes(id)) return false;

  const text = filters.q.toLowerCase();
  if (text !== "" && !row.full_text.toLowerCase().includes(text)) return false;

  if (filters.category !== "" && row.category_code !== filters.category) return false;

  if (filters.priority !== "") {
    const floor = Number(filters.priority);
    if (Number.isFinite(floor) && (row.priority_score === null || row.priority_score < floor)) {
      return false;
    }
  }

  if (filters.modes !== "" && !row.modes[filters.modes as "quick" | "standard" | "deep"]) {
    return false;
  }

  if (filters.options === "none" && row.option_count !== 0) return false;
  if (filters.options === "some" && row.option_count === 0) return false;

  const scoring = filters.scoring;
  if (scoring === "complete" && !(row.option_count > 0 && row.scored_count >= row.option_count)) {
    return false;
  }
  if (
    scoring === "incomplete" &&
    !(row.option_count > 0 && row.scored_count > 0 && row.scored_count < row.option_count)
  ) {
    return false;
  }
  if (scoring === "unscored" && row.scored_count !== 0) return false;

  if (filters.validation === "errors" && row.validation.error_count === 0) return false;
  if (
    filters.validation === "warnings" &&
    (row.validation.warning_count === 0 || row.validation.error_count > 0)
  ) {
    return false;
  }
  if (
    filters.validation === "clean" &&
    (row.validation.error_count > 0 || row.validation.warning_count > 0)
  ) {
    return false;
  }

  return true;
}

function validationCell(row: QuestionSummary) {
  if (!row.validation.ok) {
    return (
      <span
        className="block max-w-[20rem]"
        data-testid={"admin-question-validation-" + row.id}
      >
        <span className="num text-meta font-semibold text-punch-ink">
          {row.validation.error_count} {row.validation.error_count === 1 ? "error" : "errors"}
        </span>
        {row.validation.first_error !== null && (
          <span
            className="mt-1 block whitespace-normal break-words text-meta leading-snug text-ink-muted"
            data-testid={"admin-question-first-error-" + row.id}
          >
            {row.validation.first_error}
          </span>
        )}
      </span>
    );
  }
  if (row.validation.warning_count > 0) {
    return (
      <span className="block max-w-[20rem]" data-testid={"admin-question-validation-" + row.id}>
        <span className="text-meta text-ink-muted">
          {row.validation.warning_count}{" "}
          {row.validation.warning_count === 1 ? "warning" : "warnings"}
        </span>
        {row.validation.first_warning !== null && (
          <span className="mt-1 block whitespace-normal break-words text-meta leading-snug text-ink-muted">
            {row.validation.first_warning}
          </span>
        )}
      </span>
    );
  }
  return (
    <span className="text-meta text-ink-muted" data-testid={"admin-question-validation-" + row.id}>
      ok
    </span>
  );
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
            {flag.on ? flag.letter : "\u2013"}
          </span>
        </span>
      ))}
    </span>
  );
}

type SortValue = string | number | null;

function sortValue(row: QuestionSummary, key: ColumnKey): SortValue {
  switch (key) {
    case "qid":
      return row.id;
    case "q":
      return row.full_text;
    case "category":
      return row.category_code;
    case "priority":
      return row.priority_score;
    case "modes":
      return (row.modes.quick ? 1 : 0) + (row.modes.standard ? 2 : 0) + (row.modes.deep ? 4 : 0);
    case "options":
      return row.option_count;
    case "scoring":
      return row.option_count === 0 ? -1 : row.scored_count / row.option_count;
    case "validation":
      return row.validation.error_count * 100 + row.validation.warning_count;
  }
}

function compareRows(a: QuestionSummary, b: QuestionSummary, key: ColumnKey, dir: SortDir) {
  const left = sortValue(a, key);
  const right = sortValue(b, key);

  if (left === null || right === null) {
    if (left === null && right === null) return a.id.localeCompare(b.id);
    return left === null ? 1 : -1;
  }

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
  const rawSort = readFilter(searchParams, "sort");
  const sort: ColumnKey = FILTER_KEYS.includes(rawSort as ColumnKey)
    ? (rawSort as ColumnKey)
    : "category";
  const dir: SortDir = readFilter(searchParams, "dir") === "desc" ? "desc" : "asc";
  const rawPage = Number.parseInt(readFilter(searchParams, "page"), 10);

  const [code, setCode] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [gateBusy, setGateBusy] = useState(false);
  const [list, setList] = useState<QuestionList | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      <ModHeader unlocked onLock={lock} section="Questions" />
      <main id="main-content" tabIndex={-1} className="py-10 md:py-12">
        <Container width="page">
          <SectionIntro
            level={1}
            size="heading"
            eyebrow="Moderator"
            title="Questions"
            lede="Every row is validated by shared/rules before it is rendered. Filter any column, open a question, and come back to the same table."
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
              data-testid="admin-new-question"
            >
              New question
            </ButtonLink>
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

          <FilterBar>
            <FilterInput
              label="Id contains"
              value={columnFilters.qid}
              onChange={(value) => changeColumn("qid", value)}
            />
            <FilterSelect
              label="Category"
              value={columnFilters.category}
              onChange={(value) => changeColumn("category", value)}
              options={[
                { value: "", label: "Any" },
                ...(list?.categories ?? []).map((category) => ({
                  value: category,
                  label: category,
                })),
              ]}
            />
            <FilterInput
              label="Question contains"
              value={columnFilters.q}
              onChange={(value) => changeColumn("q", value)}
            />
            <FilterInput
              label="Priority at least"
              value={columnFilters.priority}
              onChange={(value) => changeColumn("priority", value)}
              placeholder="Any"
              inputMode="numeric"
            />
            <FilterSelect
              label="Modes include"
              value={columnFilters.modes}
              onChange={(value) => changeColumn("modes", value)}
              options={[
                { value: "", label: "Any" },
                { value: "quick", label: "Quick" },
                { value: "standard", label: "Standard" },
                { value: "deep", label: "Deep" },
              ]}
            />
            <FilterSelect
              label="Options"
              value={columnFilters.options}
              onChange={(value) => changeColumn("options", value)}
              options={[
                { value: "", label: "Any" },
                { value: "none", label: "None" },
                { value: "some", label: "1 or more" },
              ]}
            />
            <FilterSelect
              label="Scoring"
              value={columnFilters.scoring}
              onChange={(value) => changeColumn("scoring", value)}
              options={[
                { value: "", label: "Any" },
                { value: "complete", label: "Complete" },
                { value: "incomplete", label: "Incomplete" },
                { value: "unscored", label: "Unscored" },
              ]}
            />
            <FilterSelect
              label="Validation"
              value={columnFilters.validation}
              onChange={(value) => changeColumn("validation", value)}
              options={[
                { value: "", label: "Any" },
                { value: "errors", label: "Errors" },
                { value: "warnings", label: "Warnings" },
                { value: "clean", label: "Clean" },
              ]}
            />
          </FilterBar>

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
                      className="card lift block p-3 shadow-plate hover:bg-paper"
                    >
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0 text-control font-medium text-ink">
                          <span className="break-words">{row.full_text}</span>
                        </span>
                        <span className="num shrink-0 text-meta text-ink-muted">{row.id}</span>
                      </span>
                      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
                        <div>
                          <dt className="meta">Category</dt>
                          <dd className="text-control text-ink-soft">{row.category_code}</dd>
                        </div>
                        <div>
                          <dt className="meta">Priority</dt>
                          <dd className="num text-control text-ink-soft">{row.priority_score ?? "\u2014"}</dd>
                        </div>
                        <div>
                          <dt className="meta">Modes</dt>
                          <dd className="text-control">{modeCell(row)}</dd>
                        </div>
                        <div>
                          <dt className="meta">Options</dt>
                          <dd className="num text-control text-ink-soft">{row.option_count}</dd>
                        </div>
                        <div>
                          <dt className="meta">Scoring</dt>
                          <dd className="num text-control text-ink-soft">
                            {row.scored_count} of {row.option_count}
                          </dd>
                        </div>
                        <div>
                          <dt className="meta">Validation</dt>
                          <dd className="text-control">{validationCell(row)}</dd>
                        </div>
                      </dl>
                    </Link>
                  </li>
                ))}
              </ul>

              <div className="card mt-4 hidden max-h-[70vh] overflow-auto shadow-plate md:block">
                <table className="w-full min-w-[60rem] border-collapse text-left">
                  <thead className="sticky top-0 z-20 bg-paper-raised">
                    <tr>
                      <SortHeader label="Id" column="qid" sort={sort} dir={dir} onSort={changeSort} />
                      <SortHeader label="Category" column="category" sort={sort} dir={dir} onSort={changeSort} />
                      <SortHeader label="Question" column="q" sort={sort} dir={dir} onSort={changeSort} />
                      <SortHeader label="Priority" column="priority" sort={sort} dir={dir} onSort={changeSort} align="right" />
                      <SortHeader label="Modes" column="modes" sort={sort} dir={dir} onSort={changeSort} />
                      <SortHeader label="Options" column="options" sort={sort} dir={dir} onSort={changeSort} align="right" />
                      <SortHeader label="Scoring" column="scoring" sort={sort} dir={dir} onSort={changeSort} />
                      <SortHeader label="Validation" column="validation" sort={sort} dir={dir} onSort={changeSort} />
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
