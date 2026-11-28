"use client";

import Link from "next/link";
import { ArrowLeft, Lock, MessageSquare, Terminal } from "lucide-react";

/**
 * The moderator's half of the roadmap masthead.
 *
 * It used to be a whole header (`_RoadmapHeader`), which is how the site ended
 * up with three of them. The band, the wordmark and the column now come from
 * `SiteHeader`; these controls are what `/roadmap` alone needs, so they are
 * passed into its `actions` slot.
 *
 * The feedback queue appears only once the code is unlocked, so the
 * reader-facing page never links to it.
 */
export function RoadmapActions({
  unlocked,
  onLock,
  onUnlock,
}: {
  unlocked: boolean;
  onLock: () => void;
  onUnlock: () => void;
}) {
  return (
    <>
      {unlocked ? (
        <>
          <span className="meta hidden items-center gap-1.5 border border-punch-500/40 bg-punch-50 px-2 py-1 font-bold text-punch-ink sm:inline-flex">
            <span className="h-1 w-1 rounded-full bg-punch-500" aria-hidden="true" />
            Editing
          </span>
          <button
            type="button"
            onClick={onLock}
            className="flex items-center gap-1.5 border border-rule-strong bg-paper-raised px-2.5 py-1.5 text-meta font-medium text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
          >
            <Lock aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
            Lock
          </button>
          <Link
            href="/mod/feedback"
            className="flex items-center gap-1.5 border border-rule-strong bg-paper-raised px-2.5 py-1.5 text-meta font-medium text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
          >
            <MessageSquare aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
            Feedback
          </Link>
        </>
      ) : (
        <button
          type="button"
          onClick={onUnlock}
          className="flex items-center gap-1.5 border border-rule-strong bg-paper-raised px-2.5 py-1.5 text-meta font-medium text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
        >
          <Terminal aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span className="hidden sm:inline">Moderate</span>
          <span className="sr-only sm:hidden">Moderate the roadmap</span>
        </button>
      )}

      <Link
        href="/"
        className="flex items-center gap-1.5 border border-rule-strong bg-paper-raised px-2.5 py-1.5 text-meta font-medium text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
        <span className="hidden sm:inline">Main page</span>
        <span className="sr-only sm:hidden">Back to the main page</span>
      </Link>
    </>
  );
}
