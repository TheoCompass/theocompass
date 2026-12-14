import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Deployment note: this app is built for Cloudflare Pages with the
// @cloudflare/next-on-pages adapter (see README → Frontend Deployment).
// `frontend/.npmrc` sets legacy-peer-deps=true to avoid an ERESOLVE conflict
// between next-on-pages' peer (workers-types ^4) and the latest wrangler
// (workers-types ^5) that `npx` pulls in during the Pages build.
const nextConfig: NextConfig = {
  /**
   * `/_next/image` is a server endpoint, and this app deploys as static output
   * behind `@cloudflare/next-on-pages`, which does not implement it. With the
   * optimizer on, every `<Image>` in the app resolved to a
   * `/_next/image?url=…&w=…` URL that has nothing to answer it: the hero banner,
   * the header wordmark's logo and the logo inside the export frame would all
   * have arrived as a 404 - the export one silently, as a hole in a rasterised
   * PNG.
   *
   * The files are already sized for their slots (`banner.avif` is 2400x1000 at
   * 109 KB, the logos are 96px for displays of 28-40px), so there is nothing
   * left for the optimizer to win. Turning it off serves `public/` as it is,
   * which is also what the export rasteriser wants: a same-origin PNG it can
   * read without decoding anything exotic.
   */
  images: { unoptimized: true },

  /**
   * The quiz rules live in `shared/rules` at the repository root so the worker
   * and this app import one implementation (see `shared/rules/index.js`). The
   * moderator editor under `app/admin/denominations` imports that module
   * directly; Turbopack refuses to resolve above its root, which defaults to
   * the folder holding this lockfile. Pointing the root one level up makes the
   * cross-folder import resolve in `next dev` and in `next build` without
   * copying a rule into the app.
   */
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


