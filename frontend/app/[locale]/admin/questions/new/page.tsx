import type { Metadata } from "next";
import { QuestionCreatePage } from "../_components/_QuestionCreatePage";
export const runtime = "edge";
export const metadata: Metadata = {
  title: "New question | TheoCompass",
  robots: { index: false, follow: false },
};
export default function NewQuestionRoute() {
  return <QuestionCreatePage />;
}
