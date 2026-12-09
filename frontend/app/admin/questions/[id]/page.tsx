import type { Metadata } from "next";
import { QuestionEditorPage } from "../_components/_QuestionEditorPage";

/**
 * One question, editable.
 *
 * The id comes from the path so a record can be linked to directly from the
 * list. Everything below the gate is loaded in the browser.
 */
export const metadata: Metadata = {
  title: "Edit question | TheoCompass",
  robots: { index: false, follow: false },
};

export default async function QuestionRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <QuestionEditorPage id={id} />;
}
