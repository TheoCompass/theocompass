import QuizController from "./_QuizController";

// Cloudflare Pages has no Node server; this route must run on the edge.
export const runtime = "edge";

export default function QuizPage() {
  return <QuizController />;
}