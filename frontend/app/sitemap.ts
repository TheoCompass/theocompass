import type { MetadataRoute } from "next";
import { LOCALES } from "../i18n/locales";
const BASE_URL = "https://theocompass.com";
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  const paths = [
    { path: "/", changeFrequency: "weekly" as const, priority: 1 },
    { path: "/christian-denominations", changeFrequency: "weekly" as const, priority: 0.9 },
    {
      path: "/roadmap",
      changeFrequency: "weekly" as const,
      priority: 0.6,
    },
    {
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
