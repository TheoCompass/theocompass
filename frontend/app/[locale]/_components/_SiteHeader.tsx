import Image from "next/image";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { BackButton } from "./_BackButton";
import { Container, type ContainerWidth } from "./_Container";
import { MobileMenu } from "./_MobileMenu";
import { QuizEntryButton } from "./_QuizEntryButton";
import { cx } from "./_cx";
import { SITE_NAV } from "../../../lib/site";
import { Link } from "../../../i18n/navigation";

/** Which catalog key names each destination in `SITE_NAV`. */
const NAV_KEYS: Record<(typeof SITE_NAV)[number]["href"], "nav_quiz" | "nav_denominations" | "nav_roadmap" | "nav_changelog"> = {
  "/christian-denominations": "nav_quiz",
  "/denominations": "nav_denominations",
  "/roadmap": "nav_roadmap",
  "/changelog": "nav_changelog",
};

/**
 * The site's masthead: one 3.5rem band, at every width.
 *
 * There were three headers. The landing page's was a full-bleed row with a
 * wordmark at `text-lg md:text-xl` and its own drawer; `/roadmap`'s was a paper
 * band with a `text-base md:text-lg` wordmark and two moderator buttons; the
 * changelog's was a third copy with a different link on the right. All three
 * said "TheoCompass" at a different size above a page that used a different
 * column width.
 *
 * This is the quiz's `_PageHeader` shape - `chrome-band`, `sticky`, `z-30`,
 * `h-14`, the height the results page's sticky bar and `scroll-margin-top` are
 * already measured against - with the marketing column inside it. The wordmark
 * takes the quiz's own step (`body`, then `heading` from `sm`), so the site name
 * is the same size on the quiz and around it.
 *
 * `section` is the one-word suffix ("Roadmap"), `actions` is whatever the page
 * needs on the right, and `nav` is the site's three destinations plus the quiz
 * call to action. A page whose own row is already full - `/roadmap` with its
 * moderator controls - passes `nav={false}` and keeps the drawer, which carries
 * the same three links on every page.
 */
export function SiteHeader({
  width = "article",
  section,
  current,
  nav = true,
  actions,
}: {
  /** The page's own column, so the masthead and the body share a left edge. */
  width?: ContainerWidth;
  section?: string;
  /** Marks the current page in the nav and the drawer. */
  current?: string;
  nav?: boolean;
  actions?: ReactNode;
}) {
  const t = useTranslations("site_chrome");
  const a11y = useTranslations("a11y");

  return (
    <header className="chrome-band sticky top-0 z-30">
      <Container width={width} className="flex h-14 items-center gap-3">
        <BackButton />

        <Link href="/" aria-label={a11y("theo_compass_home")} className="flex shrink-0 items-center gap-2.5">
          <Image
            src="/logo.png"
            alt=""
            width={28}
            height={28}
            className="h-7 w-7 object-contain"
            priority
          />
          <span className="font-display text-body leading-tight font-semibold tracking-tight text-ink sm:text-heading">
            TheoCompass
          </span>
          {/* The suffix is the page's name for the width where the nav cannot
              say it. From `md` the nav is on the row and marks the current page
              with `aria-current`, so the suffix is a second copy of the same
              word — and the row is four destinations plus the quiz button now,
              which is wider than the `article` column holds. A page that passes
              `nav={false}` (`/roadmap`'s own row of controls takes that place)
              keeps the suffix at every width, because nothing else names it. */}
          {section && (
            <span className={cx("meta hidden whitespace-nowrap sm:inline", nav && "lg:hidden")}>{section}</span>
          )}
        </Link>

        {nav && (
          <nav
            aria-label={a11y("site")}
            className="ml-auto hidden items-center gap-5 text-control font-medium lg:flex"
          >
            {SITE_NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current === item.href ? "page" : undefined}
                className={cx(
                  "shrink-0 whitespace-nowrap transition-colors hover:text-ink",
                  current === item.href ? "text-ink" : "text-ink-muted",
                )}
              >
                {t(NAV_KEYS[item.href])}
              </Link>
            ))}
            <QuizEntryButton size="sm" className="shrink-0 whitespace-nowrap">
              {t("start_the_quiz")}
            </QuizEntryButton>
          </nav>
        )}

        {/* `ml-auto` here, and only here on a phone. The desktop nav above owns
            it from `md` up, where the drawer is gone; giving both an auto margin
            at that width would split the free space and centre the nav. */}
        <div className={cx("ml-auto flex items-center gap-1.5", nav && "lg:ml-0")}>
          {actions}
          <MobileMenu current={current} />
        </div>
      </Container>
    </header>
  );
}
