"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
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
