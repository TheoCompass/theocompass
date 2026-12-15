import type { ReactNode } from "react";
import { cx } from "./_cx";

/**
 * The one page column.
 *
 * There were five containers: `max-w-3xl` on the landing page, `max-w-[64rem]`
 * on `/roadmap`, `max-w-3xl` again on `/changelog`, the quiz's fixed set, and a
 * header on each that used none of them — `md:px-12` on a full-bleed row, so at
 * 1440px the wordmark sat 288px left of the column it belonged to. Every page
 * now picks a width from this set, and its header uses the same one, which is
 * the only thing that makes two left edges agree.
 *
 * The gutter scale is the quiz's (`px-5 md:px-8 lg:px-10`), because it is the
 * one that was actually tuned: 20px on a phone, 32 on a tablet, 40 on desktop.
 * Bands that bleed to the viewport edge take the negative of it — see
 * `SHELL_GUTTERS` in `_Shell`'s callers, and the sticky month rows on
 * `/changelog`, which match it exactly or fail to sit flush with the column.
 */
export const WIDTHS = {
  /** Results and dashboards - the quiz's desktop width. */
  page: "max-w-[84rem]",
  /** A long single column: `/roadmap`, instructions. */
  reading: "max-w-[64rem]",
  /** Prose: quiz questions, a form. */
  prose: "max-w-[46rem]",
  /** The marketing column: the landing page, `/changelog`. */
  article: "max-w-3xl",
  /** Edge-to-edge (heroes, export canvases). */
  full: "max-w-none",
} as const;

export type ContainerWidth = keyof typeof WIDTHS;

export const SHELL_GUTTERS = "px-5 md:px-8 lg:px-10";

export function Container({
  children,
  width = "page",
  gutter = SHELL_GUTTERS,
  as = "div",
  id,
  className,
  tabIndex,
}: {
  children: ReactNode;
  width?: ContainerWidth;
  /** Override only for a band whose bleed needs different numbers. */
  gutter?: string;
  /** `main` when the column is the page's landmark, `div` inside a band. */
  as?: "div" | "main" | "section" | "footer" | "header";
  id?: string;
  /** The skip link's target: `-1` lets it take focus without joining the tab order. */
  tabIndex?: number;
  className?: string;
}) {
  const Tag = as;
  return (
    <Tag id={id} tabIndex={tabIndex} className={cx("mx-auto w-full", WIDTHS[width], gutter, className)}>
      {children}
    </Tag>
  );
}
