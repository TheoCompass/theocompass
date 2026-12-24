import { Suspense } from "react";
import type { Metadata } from "next";
import { QuestionList } from "./_components/_QuestionList";
export const runtime = "edge";
export const metadata: Metadata = {
  title: "Questions | TheoCompass",
  robots: { index: false, follow: false },
};
export default function QuestionsRoute() {
  return (
    <Suspense fallback={<p className="meta mx-auto max-w-md px-5 py-12">Loading&hellip;</p>}>
      <QuestionList />
    </Suspense>
  );
}
