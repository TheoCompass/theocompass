"use client";

import Script from "next/script";
import { useConsent } from "../../lib/consent";

const GA_MEASUREMENT_ID = "G-4S4RJ1Y66Z";

/**
 * GA4, loaded only after the visitor pressed Accept in the consent bar.
 *
 * There is no server-rendered gtag any more: the server cannot know the
 * cookie, and a script emitted before the choice cannot be taken back. Once
 * consent is granted the loader mounts (no reload needed) and `gtag('config')`
 * sends the usual page_view for this page.
 */
export default function Analytics() {
  const consent = useConsent();
  if (consent !== "granted") return null;

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
      />
      <Script id="ga4-config" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_MEASUREMENT_ID}');
        `}
      </Script>
    </>
  );
}
