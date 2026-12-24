"use client";
import { Link } from "../../../../../i18n/navigation";
import type { DenominationSummary } from "../_api";
import { AdminPager } from "../../_components/_AdminPager";
import { SortHeader, type SortDir } from "../../_components/_SortHeader";
import { PAGE_SIZE, detailHref, displayName, type ColumnKey } from "./_denominationListModel";
function validationCell(row: DenominationSummary) {
  if (row.validation.ok) {
    return (
      <span className="text-meta text-ink-muted" data-testid={"admin-denomination-validation-" + row.id}>
        ok
      </span>
    );
  }
  return (
    <span className="block max-w-[20rem]" data-testid={"admin-denomination-validation-" + row.id}>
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
export function DenominationRows({
  pageRows,
  fromPath,
  sort,
  dir,
  page,
  total,
  onSort,
  onPage,
}: {
  pageRows: DenominationSummary[];
  fromPath: string;
  sort: ColumnKey;
  dir: SortDir;
  page: number;
  total: number;
  onSort: (column: string) => void;
  onPage: (page: number) => void;
}) {
  if (pageRows.length === 0) return null;
  return (
    <>
      <ul className="mt-4 space-y-2 md:hidden">
        {pageRows.map((row) => (
          <li key={row.id}>
            <Link
              href={detailHref(row.id, fromPath)}
              className="card lift flex min-h-[44px] items-start justify-between gap-3 p-3 shadow-plate hover:bg-paper"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-control font-medium leading-snug text-ink">
                  <span className="line-clamp-2 break-words">{displayName(row)}</span>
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
              <SortHeader label="Id" column="did" sort={sort} dir={dir} onSort={onSort} />
              <SortHeader label="Name" column="name" sort={sort} dir={dir} onSort={onSort} />
              <SortHeader label="Family" column="family" sort={sort} dir={dir} onSort={onSort} />
              <SortHeader label="Active" column="active" sort={sort} dir={dir} onSort={onSort} align="right" />
              <SortHeader label="Answers" column="answers" sort={sort} dir={dir} onSort={onSort} align="right" />
              <SortHeader label="Quick" column="quick" sort={sort} dir={dir} onSort={onSort} align="right" />
              <SortHeader label="Validation" column="validation" sort={sort} dir={dir} onSort={onSort} />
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
                    href={detailHref(row.id, fromPath)}
                    className="text-control font-medium text-ink underline-offset-2 hover:text-accent-deep hover:underline"
                  >
                    {displayName(row)}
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

      <AdminPager page={page} pageSize={PAGE_SIZE} total={total} onPage={onPage} />
    </>
  );
}
