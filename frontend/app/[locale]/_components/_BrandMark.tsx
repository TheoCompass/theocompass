"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { Link } from "../../../i18n/navigation";

const MARK = "flex min-h-[44px] min-w-0 items-center gap-2.5 transition-opacity hover:opacity-80";

/**
 * The one Logo lockup used by every masthead: site, quiz, roadmap, moderator.
 *
 * Same 28px mark, same `body → heading` wordmark step, same 44px-tall hit area.
 * A page supplies what the mark does (link home or guarded button) and any
 * short section suffix; it never redraws the lockup itself.
 */
export function BrandMark({
  href,
  onClick,
  suffix,
  ariaLabel,
  className,
  hideWordmarkAtTiny = false,
}: {
  href?: string;
  onClick?: () => void;
  suffix?: ReactNode;
  ariaLabel?: string;
  className?: string;
  /** Admin mastheads at 320px keep the mark but drop the wordmark to fit their controls. */
  hideWordmarkAtTiny?: boolean;
}) {
  const content = (
    <>
      <Image
        src="/logo.png"
        alt=""
        width={28}
        height={28}
        className="h-7 w-7 shrink-0 rounded-card object-contain"
        priority
      />
      <span className={`min-w-0 truncate font-display text-body leading-tight font-semibold tracking-tight text-ink sm:text-heading ${hideWordmarkAtTiny ? "max-[359px]:hidden" : ""}`}>
        TheoCompass
      </span>
      {suffix}
    </>
  );

  if (href !== undefined) {
    return (
      <Link
        href={href}
        aria-label={ariaLabel}
        className={`${MARK} shrink-0 ${className ?? ""}`}
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={`${MARK} min-w-0 ${className ?? ""}`}
    >
      {content}
    </button>
  );
}
