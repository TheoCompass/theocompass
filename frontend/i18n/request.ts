import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { routing, type AppLocale } from './routing';
import { mergeMessages, type MessageTree } from './mergeMessages';

// Static import per locale: adding a language is one entry here plus its file.
const catalogs: Record<AppLocale, () => Promise<MessageTree>> = {
  en: () => import('../messages/en.json').then((module) => module.default as MessageTree),
  'zh-Hans': () => import('../messages/zh-Hans.json').then((module) => module.default as MessageTree),
};

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale: AppLocale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;
  const [english, translated] = await Promise.all([catalogs.en(), catalogs[locale]()]);
  return {
    locale,
    messages: locale === 'en' ? english : mergeMessages(english, translated),
  };
});
