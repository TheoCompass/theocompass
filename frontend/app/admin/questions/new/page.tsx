import type { Metadata } from "next";
import { QuestionCreatePage } from "../_components/_QuestionCreatePage";

/**
 * A new question, starting empty.
 *
 * Static shell like the list; the form needs the moderator code before it can
 * read the known categories or write anything.
 */
export const metadata: Metadata = {
  title: "New question | TheoCompass",
  robots: { index: false, follow: false },
};

export default function NewQuestionRoute() {
  return <QuestionCreatePage />;
}
