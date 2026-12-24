import type { Metadata } from "next";
import { Suspense } from "react";
import { DenominationMatrixPage } from "../_components/_DenominationMatrixPage";
export const runtime = "edge";
export const metadata: Metadata = {
  title: "Denomination matrix | TheoCompass",
  robots: { index: false, follow: false },
};
export default function DenominationMatrixRoute() {
  return (
    <Suspense fallback={<p className="meta">Loading&hellip;</p>}>
      <DenominationMatrixPage />
    </Suspense>
  );
}
