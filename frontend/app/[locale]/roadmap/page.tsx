import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { RoadmapExplorer } from "./_components/_RoadmapExplorer";

/**
 * The detailed roadmap.
 *
 * The landing page keeps three curated milestones - Beta, Official launch and
 * Extensions - and both pages read them from `lib/roadmap.ts`; this page is the
 * whole build plan, phase by phase, task by task, with the real statuses. It is
 * a client component below this shell because the list is fetched from the
 * worker and can be edited in place by a moderator.
 */

// Cloudflare Pages has no Node server; this route must run on the edge.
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
