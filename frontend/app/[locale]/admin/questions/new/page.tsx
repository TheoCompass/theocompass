import type { Metadata } from "next";
import { QuestionCreatePage } from "../_components/_QuestionCreatePage";

/**
 * A new question, starting empty.
 *
 * Static shell like the list; the form needs the moderator code before it can
 * read the known categories or write anything.
 */
// Cloudflare Pages has no Node server; this route must run on the edge.
export const runtime = "edge";

export const metadata: Metadata = {
  title: "New question | TheoCompass",
  robots: { index: false, follow: false },
};

export default function NewQuestionRoute() {
  return <QuestionCreatePage />;
}
