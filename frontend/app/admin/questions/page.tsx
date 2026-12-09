import type { Metadata } from "next";
import { QuestionList } from "./_components/_QuestionList";

/**
 * Every question, with its mode flags, its option count and its scoring state.
 *
 * Static shell; the table itself is loaded in the browser behind the moderator
 * code, because the worker keeps the only database connection.
 */
export const metadata: Metadata = {
  title: "Questions | TheoCompass",
  robots: { index: false, follow: false },
};

export default function QuestionsRoute() {
  return <QuestionList />;
}
