import type { Metadata } from "next";
import { FeedbackQueuePage } from "./_components/_FeedbackQueue";
export const runtime = "edge";
export const metadata: Metadata = {
  title: "Feedback queue | TheoCompass",
  description: "Moderator queue for post-quiz feedback.",
  robots: { index: false, follow: false },
};
export default function FeedbackQueueRoute() {
  return <FeedbackQueuePage />;
}
