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

// UI / body copy — Inter, asked for its optical-size axis too. At 11px the caps
// line gets the display cut and at 28px a name gets the text cut, so one family
// covers both rungs without either being a scaled copy of the other.
//
// This replaces Archivo, which an earlier version of this file chose
// "deliberately not Inter". That was a taste call, not a constraint; the two
// families are now Inter and one serif, and nothing else changed.
const inter = Inter({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-inter",
  display: "swap",
});

// Display / editorial headings — Source Serif 4, optical sizes 8 to 60.
//
// `weight` is omitted on purpose: a `weight` list pins static instances, and a
// static instance has no `opsz`; omitting it is what loads the variable font
// carrying both axes. The face this replaces was picked for an optical-size
// axis and then declared without one, so the hero h1 at 54px and the 11px
// labels shipped as the identical cut — the requested axis was never in
// effect. Requesting the axis is the whole point of this swap.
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
    // A preview locale is reachable by direct URL but is not offered to
    // search engines until its screen has been reviewed and promoted to live.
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
