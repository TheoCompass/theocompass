import type { Metadata } from "next";
import { AdminLanding } from "./_components/_AdminLanding";

/**
 * The front door to the moderator surfaces.
 *
 * A server file only for the metadata, which a `"use client"` module cannot
 * export: the page is `noindex` because it is a door, and the door's address is
 * not something a search result should advertise. The gate itself is a client
 * component because the code lives in `sessionStorage` and the redirect runs in
 * the router.
 */
// Cloudflare Pages has no Node server; this route must run on the edge.
export const runtime = "edge";

export const metadata: Metadata = {
  title: "Moderator | TheoCompass",
  description: "The moderator's way in to the denomination records, the question bank and the matrix.",
  robots: { index: false, follow: false },
};

export default function AdminRoute() {
  return <AdminLanding />;
}
