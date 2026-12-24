import { Suspense } from "react";
import type { Metadata } from "next";
import { DenominationList } from "./_components/_DenominationList";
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
