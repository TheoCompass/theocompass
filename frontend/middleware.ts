import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

export default createMiddleware(routing);

export const config = {
  // Everything except Next internals and anything with a file extension
  // (sitemap.xml, robots.txt, images…). There are no frontend API routes.
  // The bracketed `[locale]` segment is Next's internal route key after an
  // adapter rewrite, never a locale prefix a visitor typed: running the
  // middleware on it rewrites the key again until Cloudflare returns 500.
  matcher: ['/((?!_next|api|\\[locale\\]|.*\\..*).*)'],
};
