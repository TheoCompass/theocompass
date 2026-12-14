import type { MetadataRoute } from "next";
import { LOCALES } from "../i18n/locales";

/**
 * What search engines should index.
 *
 * Four pages: the landing page, the quiz, the roadmap, and the changelog. The
 * quiz's result views are client-rendered and personal (they live in a permalink
 * param), so listing them here would hand a crawler thousands of near-duplicate
 * URLs for data it cannot attribute anyway. The Museum pages, once phase 3
 * lands, belong here — that is the whole point of that phase.
 *
 * The base URL is hard-coded like the other absolute links in the app
 * (`theocompass.com` in the export frame and the quiz footer); a sitemap has to
 * be absolute, and this is the single deployment.
 */
const BASE_URL = "https://theocompass.com";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  // Each path is listed once per *live* locale. A locale in `preview` (see
  // i18n/locales.ts) is deliberately absent until its screens are reviewed.
  const paths = [
    { path: "/", changeFrequency: "weekly" as const, priority: 1 },
    { path: "/christian-denominations", changeFrequency: "weekly" as const, priority: 0.9 },
    {
      // The full build plan, linkable from the top nav.
      path: "/roadmap",
      changeFrequency: "weekly" as const,
      priority: 0.6,
    },
    {
      // Generated at build time from the Git history, so it moves with every
      // push; a lower priority than the roadmap because it is a record, not a
      // destination a first-time reader is looking for.
      path: "/changelog",
      changeFrequency: "weekly" as const,
      priority: 0.5,
    },
  ];

  return LOCALES.filter((entry) => entry.status === "live").flatMap((entry) =>
    paths.map(({ path, ...rest }) => ({
      url: `${BASE_URL}${entry.code === "en" ? "" : `/${entry.code}`}${path === "/" ? "/" : path}`,
      lastModified,
      ...rest,
    })),
  );
}
