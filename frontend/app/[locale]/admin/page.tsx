import type { Metadata } from "next";
import { AdminLanding } from "./_components/_AdminLanding";
export const runtime = "edge";
export const metadata: Metadata = {
  title: "Moderator | TheoCompass",
  description: "The moderator's way in to the denomination records, the question bank and the matrix.",
  robots: { index: false, follow: false },
};
export default function AdminRoute() {
  return <AdminLanding />;
}
