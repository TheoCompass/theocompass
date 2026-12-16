"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "../../_components/_Button";

/**
 * The page control under an admin table.
 *
 * Lists are capped at 200-250 rows by the worker, so 50 a page is enough to
 * keep a table scannable without hiding anything behind a second request.
 * The page is a URL key, so it survives opening a record and coming back.
 */
export function AdminPager({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0 || pages === 1) return null;

  return (
    <nav aria-label="Table pages" className="mt-4 flex items-center justify-between gap-3">
      <p className="meta">
        Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
          className="min-w-[44px] px-2"
        >
          <ChevronLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
        </Button>
        <span className="num text-meta text-ink-muted">
          Page {page} of {pages}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onPage(page + 1)}
          disabled={page >= pages}
          aria-label="Next page"
          className="min-w-[44px] px-2"
        >
          <ChevronRight aria-hidden className="h-4 w-4" strokeWidth={1.75} />
        </Button>
      </div>
    </nav>
  );
}
