import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
const nextConfig: NextConfig = {
  images: { unoptimized: true },
  turbopack: { root: path.join(process.cwd(), "..") },
  /**
   * The Cloudflare Pages adapter runs a Vercel build that sets its own
   * `outputFileTracingRoot` to this folder. That conflicts with the Turbopack
   * root above, so `npm run build` uses webpack (`next build --webpack`) for
   * production. Webpack needs `externalDir` to resolve the same cross-folder
   * `shared/rules` import; the module is bundled, so it needs no runtime copy.
   */
  experimental: { externalDir: true },
};
const withNextIntl = createNextIntlPlugin("./i18n/request.ts");
export default withNextIntl(nextConfig);
