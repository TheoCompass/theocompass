import type { Metadata } from "next";
import { FoundingMembersPage } from "./_components/_FoundingMembersList";

/**
 * The founding-member list.
 *
 * Not linked from anywhere public, not in the sitemap, and `noindex` here as
 * well: the page is empty without the moderator code, and a crawler that found
 * the URL would index a prompt for a password. The list itself is fetched in
 * the browser, behind `X-Admin-Code` -- see `theocompass-api/src/founding-members.ts`.
 */
// Cloudflare Pages has no Node server; this route must run on the edge.
export const runtime = "edge";

export const metadata: Metadata = {
  title: "Founding members | TheoCompass",
  description: "Moderator list of founding-member signups.",
  robots: { index: false, follow: false },
};

export default function FoundingMembersRoute() {
  return <FoundingMembersPage />;
}
