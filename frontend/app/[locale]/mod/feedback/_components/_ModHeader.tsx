"use client";

import Image from "next/image";
import { Link } from "../../../../../i18n/navigation";
import { useRouter } from "../../../../../i18n/navigation";
import { ArrowLeft, House, Lock, Map } from "lucide-react";
import { Container } from "../../../_components/_Container";
import { AdminNav } from "../../../admin/_components/_AdminNav";
import {
  allowConfirmedLeave,
  UNSAVED_CHANGES_MESSAGE,
} from "../../../admin/_components/_useUnsavedChanges";

/**
 * Chrome for the moderator pages.
 *
 * Two rows: the identity band (site mark, the word "Moderator", and the one way
 * out) and, once the code is open, the section rail. The rail is what turns
 * these pages from four separate forms into a desk you can move around; the
 * band stays deliberately quiet so it never competes with the work below it.
 *
 * The wordmark is `SiteHeader`'s recipe, not a copy of it: this band is the same
 * shape at a narrower width, so a reader who arrives from the site header sees
 * the same lockup. The controls keep their own compact height — 40px
 * `Button`s would make this band taller than the one it echoes — but they take
 * the system's `control` step, which is the step for every button in the app.
 */

const MOD_BUTTON =
  "flex items-center gap-1.5 rounded-card border border-rule-strong px-2.5 py-1.5 text-control font-medium text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink";

export function ModHeader({
  unlocked,
  onLock,
  section,
  width = "page",
  dirty = false,
}: {
  unlocked: boolean;
  onLock?: () => void;
  /** Which surface this band belongs to, shown after "Moderator". */
  section?: string;
  /** The reading width is for editors; the desk uses the page width. */
  width?: "page" | "reading";
  /** When true, Back and Lock ask before throwing away the editor's work. */
  dirty?: boolean;
}) {
  const router = useRouter();
  const confirmLeave = () => !dirty || window.confirm(UNSAVED_CHANGES_MESSAGE);

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-paper">
      <Container width={width} className="flex items-center gap-3 py-2.5 md:py-3">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <Image
            src="/logo.png"
            alt=""
            width={32}
            height={32}
            className="h-7 w-7 shrink-0 object-contain"
            priority
          />
          <span className="font-display text-body leading-tight font-semibold tracking-tight text-ink sm:text-heading">
            TheoCompass
          </span>
          <span className="meta hidden whitespace-nowrap xl:inline">
            Moderator{section ? ` / ${section}` : ""}
          </span>
        </Link>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!confirmLeave()) return;
              if (dirty) allowConfirmedLeave();
              if (window.history.length > 1) router.back();
              else router.push("/");
            }}
            className={MOD_BUTTON}
            aria-label="Back to the previous page"
          >
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">Back</span>
          </button>

          {unlocked && onLock && (
            <button
              type="button"
              onClick={() => {
                if (!confirmLeave()) return;
                onLock();
              }}
              className={MOD_BUTTON}
            >
              <Lock aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Lock</span>
              <span className="sr-only sm:hidden">Lock the moderator pages</span>
            </button>
          )}

          <Link href="/roadmap" className={MOD_BUTTON}>
            <Map aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">Roadmap</span>
            <span className="sr-only sm:hidden">Open the roadmap</span>
          </Link>

          <Link href="/" className={MOD_BUTTON}>
            <House aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">Main page</span>
            <span className="sr-only sm:hidden">Back to the main page</span>
          </Link>
        </div>
      </Container>

      {unlocked && (
        <div className="border-t border-rule bg-paper-raised">
          <Container width={width}>
            <AdminNav />
          </Container>
        </div>
      )}
    </header>
  );
}
