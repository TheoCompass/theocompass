"use client";
import Script from "next/script";
import { useConsent } from "../../lib/consent";
const GA_MEASUREMENT_ID = "G-4S4RJ1Y66Z";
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
