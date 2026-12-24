import type { Metadata } from "next";
import { FoundingMembersPage } from "./_components/_FoundingMembersList";
export const runtime = "edge";
export const metadata: Metadata = {
  title: "Founding members | TheoCompass",
  description: "Moderator list of founding-member signups.",
  robots: { index: false, follow: false },
};
export default function FoundingMembersRoute() {
  return <FoundingMembersPage />;
}
