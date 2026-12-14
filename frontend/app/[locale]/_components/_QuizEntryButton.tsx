"use client";

import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ButtonLink, type ButtonLinkProps } from "./_Button";

/** Written by the quiz when a finished result is saved in this browser. */
const RESULTS_KEY = "theocompass_final_results";

function hasSavedResults(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(RESULTS_KEY);
    if (!raw) return false;
    const saved: unknown = JSON.parse(raw);
    return (
      typeof saved === "object" &&
      saved !== null &&
      "matches" in saved &&
      Array.isArray(saved.matches) &&
      saved.matches.length > 0
    );
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/**
 * The quiz entry CTA follows the result already saved on this device.
 *
 * The server cannot see localStorage, so the first snapshot is unsaved; after
 * hydration (or a client navigation) the label follows the stored result and
 * updates if another tab clears or replaces it. A partial run is not a result.
 */
export function QuizEntryButton({
  children,
  ...props
}: Omit<ButtonLinkProps, "href" | "children"> & { children: ReactNode }) {
  const t = useTranslations("site_chrome");
  const saved = useSyncExternalStore(subscribe, hasSavedResults, () => false);

  return (
    <ButtonLink {...props} href="/christian-denominations">
      {saved ? t("see_your_results") : children}
    </ButtonLink>
  );
}
