import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { RoadmapExplorer } from "./_components/_RoadmapExplorer";
export const runtime = "edge";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const title = t("roadmap_title");
  const description = t("roadmap_description");
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: "TheoCompass",
      type: "website",
    },
  };
}
export default function RoadmapPage() {
  return <RoadmapExplorer />;
}
