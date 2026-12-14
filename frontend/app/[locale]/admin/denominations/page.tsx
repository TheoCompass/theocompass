import { Suspense } from "react";
import type { Metadata } from "next";
import { DenominationList } from "./_components/_DenominationList";

/**
 * The denomination index.
 *
 * Not linked from anywhere and `noindex`: the page is empty without the
 * moderator code, and the rows are fetched in the browser behind
 * `X-Admin-Code` (see `theocompass-api/src/admin-denominations.ts`). The
 * validation column is computed by the worker from shared/rules, so this page
 * renders the same verdict the CSV validator reports.
 */
// Cloudflare Pages has no Node server; this route must run on the edge.
export const runtime = "edge";

export const metadata: Metadata = {
  title: "Denominations | TheoCompass",
  description: "Moderator index of the denomination records behind the quiz.",
  robots: { index: false, follow: false },
};

export default function DenominationsRoute() {
  return (
    <Suspense fallback={<p className="meta mx-auto max-w-md px-5 py-12">Loading&hellip;</p>}>
      <DenominationList />
    </Suspense>
  );
}
