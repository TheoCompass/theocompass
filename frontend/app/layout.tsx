import type { Metadata, Viewport } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import ClientLayout from './ClientLayout';
import { FINGERPRINT_AXIS_COUNT } from './christian-denominations/_constants';
import { SITE_TITLE, siteDescription } from '../lib/site';

// UI / body copy — Inter, asked for its optical-size axis too. At 11px the caps
// line gets the display cut and at 28px a name gets the text cut, so one family
// covers both rungs without either being a scaled copy of the other.
//
// This replaces Archivo, which an earlier version of this file chose
// "deliberately, not Inter". That was a taste call, not a constraint; the two
// families are now Inter and one serif, and nothing else changed.
const inter = Inter({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-inter",
  display: "swap",
});

// Display / editorial headings — Source Serif 4, optical sizes 8 to 60.
//
// `weight` is omitted on purpose. A `weight` list pins static instances, and a
// static instance has no `opsz`; omitting it is what loads the variable font
// carrying both axes. The face this replaces was chosen *for* an optical-size
// axis and then declared without one, so the hero h1 at 54px and the 11px
// labels shipped as the identical cut — the stated reason for the choice was
// never in effect. Requesting the axis is the whole point of this swap.
const serifDisplay = Source_Serif_4({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-serif-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: siteDescription(FINGERPRINT_AXIS_COUNT),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f1faee",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${serifDisplay.variable}`}>
      <head>
        {/* GA4 - Safe in Server Component */}
        <script async src="https://www.googletagmanager.com/gtag/js?id=G-4S4RJ1Y66Z" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', 'G-4S4RJ1Y66Z');
            `,
          }}
        />
        <link rel="icon" href="/icon.png" type="image/png" sizes="any" />
      </head>
      <body className="font-sans antialiased">
        <a
          href="#main-content"
          className="skip-link absolute left-4 top-4 z-50 bg-ink px-4 py-2 text-body font-medium text-paper focus:static"
        >
          Skip to main content
        </a>
        <ClientLayout>{children}</ClientLayout>
      </body>
    </html>
  );
}

