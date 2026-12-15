"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "../../../i18n/navigation";

/**
 * One way back, on every public page.
 *
 * The masthead wordmark is the way home; this is the way back to the page that
 * sent you here. It is hidden on the home page, where there is nowhere to go
 * back to, and falls back to the home page when the tab has no history (a
 * bookmark opened directly, for instance) so the control never does nothing.
 */
export function BackButton() {
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("common");
  const a11y = useTranslations("a11y");

  if (pathname === "/") return null;

  return (
    <button
      type="button"
      onClick={() => {
        if (window.history.length > 1) router.back();
        else router.push("/");
      }}
      aria-label={a11y("back_to_previous_page")}
      title={t("back")}
      /* 44px hit area. On phones the label is hidden, so the visual 32px box grows
         to 44px and `-mx-1.5 sm:mx-0` keeps the arrow where it was and the row at
         its old width; with the word shown from `sm` up the width already clears
         44px and the side margins are neutral again. */
      className="-mx-1.5 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-card px-2 text-control text-ink-muted transition-colors hover:bg-muted-soft hover:text-ink sm:mx-0"
    >
      <ArrowLeft aria-hidden className="h-4 w-4" strokeWidth={1.75} />
      <span className="hidden sm:inline">{t("back")}</span>
    </button>
  );
}
