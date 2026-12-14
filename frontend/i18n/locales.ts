import { hasLocale } from 'next-intl';
import { routing, type AppLocale } from './routing';

export type LocaleStatus = 'live' | 'preview';

export interface LocaleInfo {
  code: AppLocale;
  /** The language's own name, for a future switcher. */
  label: string;
  dir: 'ltr' | 'rtl';
  /**
   * `preview` = reachable by direct URL only: noindex, not in the sitemap,
   * not offered in any switcher. Promote to `live` once a translator has
   * reviewed the screen.
   */
  status: LocaleStatus;
}

export const LOCALES: LocaleInfo[] = [
  { code: 'en', label: 'English', dir: 'ltr', status: 'live' },
  { code: 'zh-Hans', label: '简体中文', dir: 'ltr', status: 'preview' },
];

export function isLocale(value: string): value is AppLocale {
  return hasLocale(routing.locales, value);
}

export function localeInfo(locale: string): LocaleInfo | undefined {
  return LOCALES.find((entry) => entry.code === locale);
}

export function isPreviewLocale(locale: string): boolean {
  return localeInfo(locale)?.status === 'preview';
}
