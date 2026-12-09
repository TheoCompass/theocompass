import type { Metadata } from "next";
import { DenominationEditorPage } from "../_components/_DenominationEditorPage";

/**
 * One denomination, editable.
 *
 * The id comes from the path so a record can be linked to directly during the
 * expansion. Everything below the gate is loaded in the browser; the worker
 * keeps the only database connection.
 */
export const metadata: Metadata = {
  title: "Edit denomination | TheoCompass",
  robots: { index: false, follow: false },
};

export default async function DenominationRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DenominationEditorPage id={id} />;
}
