"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "./_Button";
import { cx } from "./_cx";
export type AsyncState<T> =
  | { status: "loading"; data: null }
  | { status: "error"; data: null }
  | { status: "ready"; data: T };
export type AsyncResource<T> = AsyncState<T> & { retry: () => void };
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
export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cx("animate-pulse rounded-card bg-muted-soft motion-reduce:animate-none", className)}
    />
  );
}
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
