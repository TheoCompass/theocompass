import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Container, type ContainerWidth } from "./_Container";
import { MobileMenu } from "./_MobileMenu";
import { QuizEntryButton } from "./_QuizEntryButton";
import { cx } from "./_cx";
import { SITE_NAV } from "../../../lib/site";
import { Link } from "../../../i18n/navigation";
import { BrandMark } from "./_BrandMark";
const NAV_KEYS: Record<(typeof SITE_NAV)[number]["href"], "nav_denominations" | "nav_roadmap" | "nav_changelog"> = {
  "/denominations": "nav_denominations",
  "/roadmap": "nav_roadmap",
  "/changelog": "nav_changelog",
};
export function SiteHeader({
  width = "page",
  section,
  current,
  nav = true,
  actions,
}: {
  width?: ContainerWidth;
  section?: string;
  current?: string;
  nav?: boolean;
  actions?: ReactNode;
}) {
  const t = useTranslations("site_chrome");
  const a11y = useTranslations("a11y");
  return (
    <header className="chrome-band sticky top-0 z-30">
      <Container width={width} className="flex h-14 items-center gap-3">
        <BrandMark
          href="/"
          suffix={
            <>
          {/* The suffix is the page's name for the width where the nav cannot
              say it. From `lg` the nav is on the row and marks the current page
              with `aria-current`, so the suffix is a second copy of the same
              word — and the row is three destinations plus the quiz button,
              which only fits the article column from `lg`. A page that passes
              `nav={false}` (`/roadmap`'s own row of controls takes that place)
              keeps the suffix at every width, because nothing else names it. */}
          {section && (
            <span className={cx("meta hidden whitespace-nowrap sm:inline", nav && "lg:hidden")}>{section}</span>
          )}
            </>
          }
        />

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

        {/* `ml-auto` here, and only here below `lg`. The desktop nav above owns
            it from `lg` up, where the drawer is gone; giving both an auto margin
            at that width would split the free space and centre the nav. */}
        <div className={cx("ml-auto flex items-center gap-1.5", nav && "lg:ml-0")}>
          {actions}
          <MobileMenu current={current} />
        </div>
      </Container>
    </header>
  );
}
