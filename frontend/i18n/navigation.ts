import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

/**
 * Locale-aware replacements for `next/link` and `next/navigation`.
 *
 * `Link href="/changelog"` renders `/changelog` on the English site and
 * `/zh-Hans/changelog` on the Chinese one, so a translated page keeps its
 * locale when the reader follows a link. `usePathname` returns the path
 * without the locale prefix, so `pathname === "/"` is true on both home pages.
 */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
