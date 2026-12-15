"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "./_Button";
import { cx } from "./_cx";

/**
 * One shape for the strips the landing page fills in after mount.
 *
 * LiveStats, TraditionsPreview and RoadmapMilestones each made their own
 * decision about a pending and a failed request: one reserved nothing, one
 * printed "not reachable right now" with no way back, one swallowed the error
 * silently. They now all use this state machine and the blocks below: a
 * reserved skeleton while loading, then the content or one compact line with
 * Retry. None of them blocks the page — the fetch still happens after mount.
 */

export type AsyncState<T> =
  | { status: "loading"; data: null }
  | { status: "error"; data: null }
  | { status: "ready"; data: T };

export type AsyncResource<T> = AsyncState<T> & { retry: () => void };

/**
 * Load once after mount, and again when Retry is pressed.
 *
 * The loader must be referentially stable (a module-level fetcher). An
 * unmounted or superseded attempt is ignored by the `active` flag, exactly as
 * the three hand-written effects did, without leaking one more copy each.
 */
export function useAsyncResource<T>(load: () => Promise<T>): AsyncResource<T> {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<AsyncState<T>>({ status: "loading", data: null });

  useEffect(() => {
    let active = true;
    load()
      .then((data) => {
        if (active) setState({ status: "ready", data });
      })
      .catch(() => {
        if (active) setState({ status: "error", data: null });
      });
    return () => {
      active = false;
    };
  }, [attempt, load]);

  const retry = useCallback(() => {
    setState({ status: "loading", data: null });
    setAttempt((count) => count + 1);
  }, []);

  return { ...state, retry };
}

/** A quiet pulse standing in for one line or block of content. */
export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx("animate-pulse rounded-card bg-muted-soft motion-reduce:animate-none", className)}
    />
  );
}

/**
 * Wraps a decorative skeleton so the wait is announced once, by its label,
 * rather than read out shape by shape.
 */
export function AsyncLoading({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

/** One compact line plus Retry; the page around it stays usable. */
export function AsyncError({
  message,
  onRetry,
  className,
}: {
  message: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cx(
        "flex flex-wrap items-center justify-between gap-3 rounded-card border border-rule bg-paper px-3 py-2.5",
        className,
      )}
    >
      <p className="flex min-w-0 items-center gap-2 text-control text-ink-soft">
        <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.75} />
        <span>{message}</span>
      </p>
      <Button variant="secondary" size="sm" icon={RotateCcw} onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
