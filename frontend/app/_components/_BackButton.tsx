"use client";

import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/**
 * One way back, on every public page.
 *
 * The masthead wordmark is the way home; this is the way back to the page that
 * sent you here. It is hidden on the home page, where there is nowhere to go
 * back to, and falls back to the home page when the tab has no history (a
 * bookmark opened directly, for instance) so the control never does nothing.
 */
export function BackButton() {
  const pathname = usePathname();
  const router = useRouter();

  if (pathname === "/") return null;

  return (
    <button
      type="button"
      onClick={() => {
        if (window.history.length > 1) router.back();
        else router.push("/");
      }}
      aria-label="Back to the previous page"
      title="Back"
      className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-card px-2 text-control text-ink-muted transition-colors hover:bg-muted-soft hover:text-ink"
    >
      <ArrowLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
      <span className="hidden sm:inline">Back</span>
    </button>
  );
}
