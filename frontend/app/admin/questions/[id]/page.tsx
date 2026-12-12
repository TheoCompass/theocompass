import type { Metadata } from "next";
import { QuestionEditorPage } from "../_components/_QuestionEditorPage";

/**
 * One question, editable.
 *
 * The id comes from the path so a record can be linked to directly from the
 * list. Everything below the gate is loaded in the browser.
 */
export const runtime = "edge";

export const metadata: Metadata = {
  title: "Edit question | TheoCompass",
  robots: { index: false, follow: false },
};

export default async function QuestionRoute({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const from = Array.isArray(query.from) ? query.from[0] : query.from;
  // Only a path inside the admin area can become a "back" destination.
  const backHref = from?.startsWith("/admin/") ? from : undefined;
  return <QuestionEditorPage id={id} mode="edit" backHref={backHref} />;
}
