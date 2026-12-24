import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { Inter, Source_Serif_4 } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import "./globals.css";
import ClientLayout from './ClientLayout';
import { RouteFocus } from './_components/_RouteFocus';
import Analytics from './Analytics';
import { FINGERPRINT_AXIS_COUNT } from './christian-denominations/_constants';
import { DENOMINATION_COUNT } from '../../lib/site';
import { isLocale, isPreviewLocale, localeInfo } from '../../i18n/locales';
import { routing } from '../../i18n/routing';
const inter = Inter({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-inter",
  display: "swap",
});
const serifDisplay = Source_Serif_4({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-serif-display",
  display: "swap",
});
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    title: t("site_title", { count: DENOMINATION_COUNT }),
    description: t("site_description", { count: DENOMINATION_COUNT, axes: FINGERPRINT_AXIS_COUNT }),
    ...(isPreviewLocale(locale) ? { robots: { index: false, follow: true } } : {}),
  };
}
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f1faee",
};
export default async function LocaleLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "a11y" });
  const dir = localeInfo(locale)?.dir ?? "ltr";
  return (
    <html lang={locale} dir={dir} className={`${inter.variable} ${serifDisplay.variable}`}>
      <head>
        {/* GA4 is consent-gated: see app/[locale]/Analytics.tsx. */}
        <link rel="icon" href="/icon.png" type="image/png" sizes="any" />
      </head>
      <body className="font-sans antialiased">
        <a
          href="#main-content"
          className="skip-link fixed left-4 top-4 z-50 inline-flex min-h-[44px] items-center bg-ink px-4 py-2 text-body font-medium text-paper"
        >
          {t("skip_to_main_content")}
        </a>
        <NextIntlClientProvider>
          <RouteFocus />
          <ClientLayout>{children}</ClientLayout>
          <Analytics />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
