"use client";

import { ArrowLeft, Lock, MessageSquare, Terminal } from "lucide-react";
import { Button, ButtonLink } from "../../_components/_Button";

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
          <span className="meta hidden items-center gap-1.5 rounded-card border border-punch-500/40 bg-punch-50 px-2 py-1 font-semibold text-punch-ink sm:inline-flex">
            <span className="h-1 w-1 rounded-full bg-punch-500" aria-hidden="true" />
            Editing
          </span>
          <Button variant="secondary" size="sm" icon={Lock} onClick={onLock}>
            Lock
          </Button>
          <ButtonLink variant="secondary" size="sm" icon={MessageSquare} href="/mod/feedback">
            Feedback
          </ButtonLink>
        </>
      ) : (
        <Button variant="secondary" size="sm" icon={Terminal} onClick={onUnlock}>
          <span className="hidden sm:inline">Moderate</span>
          <span className="sr-only sm:hidden">Moderate the roadmap</span>
        </Button>
      )}

      <ButtonLink variant="secondary" size="sm" icon={ArrowLeft} href="/">
        <span className="hidden sm:inline">Main page</span>
        <span className="sr-only sm:hidden">Back to the main page</span>
      </ButtonLink>
    </>
  );
}
