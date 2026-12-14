"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Heading } from "./_components/_Heading";
import { Button, buttonClasses } from "./_components/_Button";

/**
 * Route-level error boundary for every page under a locale.
 *
 * Server and client render errors inside the page land here instead of on
 * Next's bare error screen. The quiz's saved progress lives in localStorage,
 * so it survives a failed render and "Try again" re-renders the route with
 * the stored data.
 */
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Page render failed", error);
  }, [error]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-paper px-6 py-16 font-sans text-ink">
      <div className="w-full max-w-xl rounded-card border border-rule bg-paper-raised p-8 shadow-plate md:p-10">
        <p className="meta">Something went wrong</p>
        <Heading level={1} size="heading" className="mt-3">
          We could not draw this page
        </Heading>
        <p className="mt-4 text-body text-ink-soft">
          An unexpected error stopped this page from loading. Your saved quiz
          progress is still on this device, so trying again should pick up
          where you left off.
        </p>
        {error.digest ? (
          <p className="mt-4 text-micro text-ink-muted">
            Error reference: <span className="num">{error.digest}</span>
          </p>
        ) : null}
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={() => reset()}>
            Try again
          </Button>
          <Link href="/christian-denominations" className={buttonClasses({ variant: "secondary" })}>
            Back to the quiz
          </Link>
        </div>
      </div>
    </main>
  );
}
