"use client";
import { useEffect, useRef } from "react";
import { Link, usePathname, useRouter } from "../../../../../i18n/navigation";
import { ArrowLeft, House, Lock, Map } from "lucide-react";
import { Container } from "../../../_components/_Container";
import { AdminNav } from "../../../admin/_components/_AdminNav";
import { BrandMark } from "../../../_components/_BrandMark";
import {
  allowConfirmedLeave,
  UNSAVED_CHANGES_MESSAGE,
} from "../../../admin/_components/_useUnsavedChanges";
const MOD_BUTTON =
  "inline-flex min-h-9 min-w-9 items-center justify-center gap-1.5 rounded-card border border-rule-strong px-2 py-1 text-control font-medium text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink";
export function ModHeader({
  unlocked,
  onLock,
  section,
  width = "page",
  dirty = false,
}: {
  unlocked: boolean;
  onLock?: () => void;
  section?: string;
  width?: "page" | "reading";
  dirty?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const headerRef = useRef<HTMLElement>(null);
  const parent = (() => {
    if (pathname === "/admin") return { href: "/", label: "the main page" };
    if (pathname === "/admin/questions" || pathname === "/admin/denominations") {
      return { href: "/admin", label: "the moderator overview" };
    }
    if (pathname.startsWith("/admin/questions/")) {
      return { href: "/admin/questions", label: "the question list" };
    }
    if (pathname === "/admin/denominations/matrix" || pathname.startsWith("/admin/denominations/")) {
      return { href: "/admin/denominations", label: "the record index" };
    }
    if (pathname === "/mod/feedback" || pathname === "/mod/founding-members") {
      return { href: "/admin", label: "the moderator overview" };
    }
    return null;
  })();
  const goBack = () => {
    if (!confirmLeave()) return;
    if (dirty) allowConfirmedLeave();
    if (parent) {
      router.push(parent.href);
      return;
    }
    let sameOrigin = false;
    try {
      sameOrigin = document.referrer !== "" && new URL(document.referrer).origin === window.location.origin;
    } catch {
      sameOrigin = false;
    }
    if (sameOrigin && window.history.length > 1) router.back();
    else router.push("/");
  };
  const confirmLeave = () => !dirty || window.confirm(UNSAVED_CHANGES_MESSAGE);
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const publish = () => {
      document.documentElement.style.setProperty(
        "--mod-header-height",
        `${header.getBoundingClientRect().height}px`,
      );
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(header);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--mod-header-height");
    };
  }, [unlocked]);
  return (
    <header ref={headerRef} className="chrome-band sticky top-0 z-40">
      <Container width={width} className="flex h-14 items-center gap-3">
        <BrandMark
          href="/"
          ariaLabel="TheoCompass home"
          hideWordmarkAtTiny
          suffix={
            <span className="meta hidden whitespace-nowrap xl:inline">
              Moderator{section ? ` / ${section}` : ""}
            </span>
          }
        />

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={goBack}
            className={MOD_BUTTON}
            aria-label={`Back to ${parent?.label ?? "the previous page"}`}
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
