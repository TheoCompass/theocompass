import { defineRouting } from 'next-intl/routing';

/**
 * Locale routing. `as-needed` keeps every English URL unprefixed (`/roadmap`)
 * while translations live under their own prefix (`/zh-Hans/roadmap`), so the
 * existing site keeps its URLs and translated pages get indexable ones.
 */
export const routing = defineRouting({
  locales: ['en', 'zh-Hans'],
  defaultLocale: 'en',
  localePrefix: 'as-needed',
});

export type AppLocale = (typeof routing.locales)[number];
