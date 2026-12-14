import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

export default createMiddleware(routing);

export const config = {
  // Everything except Next internals and anything with a file extension
  // (sitemap.xml, robots.txt, images…). There are no frontend API routes.
  matcher: ['/((?!_next|api|.*\\..*).*)'],
};
