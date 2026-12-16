"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Phones get half the cards per page (18 instead of 36).
 *
 * The directory is server-rendered and every filter is a URL parameter, so the
 * choice has to travel in the URL too or the first pagination click would lose
 * it. The server reads `phone=1`; this component only keeps that parameter in
 * sync with the viewport width and replaces the history entry (no back-button
 * noise). Without JavaScript the directory stays on the 36-card desktop page.
 */
export function PhonePageSize() {
  const router = useRouter();

  useEffect(() => {
    const phone = window.matchMedia("(max-width: 767px)");
    const sync = () => {
      const url = new URL(window.location.href);
      const hasPhone = url.searchParams.get("phone") === "1";
      if (phone.matches === hasPhone) return;
      if (phone.matches) url.searchParams.set("phone", "1");
      else url.searchParams.delete("phone");
      router.replace(`${url.pathname}${url.search}`, { scroll: false });
    };

    sync();
    phone.addEventListener("change", sync);
    return () => phone.removeEventListener("change", sync);
  }, [router]);

  return null;
}
