import type { Metadata } from "next";
import { DenominationEditorPage } from "../_components/_DenominationEditorPage";
export const runtime = "edge";
export const metadata: Metadata = {
  title: "Edit denomination | TheoCompass",
  robots: { index: false, follow: false },
};
export default async function DenominationRoute({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[]; from?: string | string[] }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const tab = Array.isArray(query.tab) ? query.tab[0] : query.tab;
  const from = Array.isArray(query.from) ? query.from[0] : query.from;
  const backHref = from?.startsWith("/admin/") ? from : undefined;
  return (
    <DenominationEditorPage
      id={id}
      tab={tab === "matrix" ? "matrix" : "record"}
      backHref={backHref}
    />
  );
}
