"use client";

import { Link } from "../../../i18n/navigation";
import { usePathname } from "../../../i18n/navigation";
import { Coffee } from "lucide-react";
import { ButtonLink } from "./_Button";
import { Container } from "./_Container";

/**
 * The site footer, in one place.
 *
 * The landing page and the results page each grew their own. Same verse, same
 * links, different type: the serif at `text-heading` on `/`, sans at `text-body`
 * under a result; a raised band on one and a flat `bg-paper` strip on the
 * other; and the project line disagreed with itself -- "informed decision" on
 * the landing page, "informed decisions" after the quiz. A reader who finished
 * the quiz met a footer that looked like a different site, which is exactly the
 * thing this system exists to prevent. Both pages now render this component, so
 * a change lands on both or on neither.
 *
 * Client, for the one link that should not point at the page you are on: the
 * home link is dropped on `/`, and the current page in the row is marked
 * `aria-current`. Same rule the header applies to its own nav.
 *
 * One size, and the same size everywhere. At `md` the verse was `text-heading` in
 * the display face, and at the display size it ran three lines on a phone and was
 * the tallest thing below the fold on a desktop, sitting under a page that had just
 * asked a reader to scroll less. A footer is the last line of the page, not a
 * second masthead, so the verse is `text-body` in the display face, italic at
 * every width. The links are `text-control`, the support action is a real
 * button rather than another quiet link, and the padding is 24px against 40px
 * (32px against 48px at `md`).
 */

const LINK =
  "inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-ink-soft transition-colors hover:text-ink";

export function SiteFooter() {
  const pathname = usePathname();

  return (
    <footer className="mt-auto w-full border-t border-rule bg-gradient-to-b from-paper-raised to-cerulean-50 py-6 md:py-8">
      <Container width="article" className="flex flex-col items-center text-center">
        <p className="verse max-w-[34ch] text-body leading-relaxed text-ink-soft md:max-w-none">
          &ldquo;He is before all things, and in him all things hold together.&rdquo; &ndash;
          Colossians 1:17
        </p>

        <nav className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-control md:gap-x-5">
          {pathname !== "/" && (
            <Link href="/" className={LINK}>
              Home
            </Link>
          )}
          <Link
            href="/roadmap"
            className={LINK}
            aria-current={pathname === "/roadmap" ? "page" : undefined}
          >
            Full roadmap
          </Link>
          <Link
            href="/changelog"
            className={LINK}
            aria-current={pathname === "/changelog" ? "page" : undefined}
          >
            Changelog
          </Link>
          <a
            href="https://www.reddit.com/r/TheoCompass"
            target="_blank"
            rel="noopener noreferrer"
            className={LINK}
          >
            Community
          </a>
          <a href="mailto:theocompass.project@gmail.com" className={LINK}>
            Contact
          </a>
          <Link href="/admin" className={LINK}>
            Moderator
          </Link>
        </nav>

        <ButtonLink
          href="https://ko-fi.com/oroq"
          target="_blank"
          rel="noopener noreferrer"
          variant="secondary"
          size="sm"
          icon={Coffee}
          className="mt-4 border-punch-300 text-punch-ink hover:border-punch-ink hover:bg-punch-soft"
        >
          Support on Ko-fi
          <span className="sr-only"> (opens in a new tab)</span>
        </ButtonLink>

        <p className="mt-4 max-w-md border-t border-rule pt-3 text-meta leading-relaxed text-ink-muted md:mt-5 md:pt-3.5">
          Each month is dozens of hours of research and code. Reader support keeps it
          moving.
        </p>

        <p className="mt-2.5 text-meta text-ink-muted">Built for informed decisions, not persuasion.</p>
        <p className="mt-0.5 text-meta text-ink-muted">&copy; 2026 Oroq / TheoCompass Project</p>
      </Container>
    </footer>
  );
}
