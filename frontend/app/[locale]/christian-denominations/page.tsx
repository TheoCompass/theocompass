import type { Metadata } from "next";
import QuizController from "./_QuizController";

// Cloudflare Pages has no Node server; this route must run on the edge.
export const runtime = "edge";

export const metadata: Metadata = {
  title: "Theological Alignment Quiz | TheoCompass",
  description:
    "Take the TheoCompass quiz: 30 questions on the doctrines that separate Christian traditions, about 30 minutes, no account needed.",
  openGraph: {
    title: "Theological Alignment Quiz | TheoCompass",
    description:
      "Take the TheoCompass quiz: 30 questions on the doctrines that separate Christian traditions, about 30 minutes, no account needed.",
    siteName: "TheoCompass",
    type: "website",
  },
};

export default function QuizPage() {
  return <QuizController />;
}
