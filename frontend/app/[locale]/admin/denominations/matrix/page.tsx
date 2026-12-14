import type { Metadata } from "next";
import { Suspense } from "react";
import { DenominationMatrixPage } from "../_components/_DenominationMatrixPage";

// Cloudflare Pages has no Node server; this route must run on the edge.
export const runtime = "edge";

export const metadata: Metadata = {
  title: "Denomination matrix | TheoCompass",
  robots: { index: false, follow: false },
};

/**
 * The cross-denomination matrix. The filter lives in the query string, so this
 * shell stays static and the client page reads the URL on mount; useSearchParams
 * needs a Suspense boundary in the App Router.
 */
export default function DenominationMatrixRoute() {
  return (
    <Suspense fallback={<p className="meta">Loading&hellip;</p>}>
      <DenominationMatrixPage />
    </Suspense>
  );
}
