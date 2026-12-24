import type { Metadata } from "next";
import { QuestionEditorPage } from "../_components/_QuestionEditorPage";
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
  const backHref = from?.startsWith("/admin/") ? from : undefined;
  return <QuestionEditorPage id={id} mode="edit" backHref={backHref} />;
}
