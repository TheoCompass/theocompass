import type { CSSProperties, ReactNode } from "react";
import { cx } from "./_cx";

/**
 * The heading recipe, and the block every section opens with.
 *
 * Eighteen headings across four pages spelled out their own type — `text-2xl
 * md:text-3xl`, `text-xl`, `text-lg md:text-xl`, `text-3xl md:text-4xl` — so a
 * new section had to pick a size from memory, and two headings at the same
 * level could disagree. This is the whole vocabulary:
 *
 *   display  the landing hero's h1. Once per site, never inside a panel.
 *   heading  every other h1, and every h2.
 *   sub      an h3: the 13px label that opens a block, at 600.
 *   label    the 11px `.meta` caps line, when the thing it labels is a heading.
 *            "Runs recorded" over a chart is in the outline, so it needs an
 *            element; it is also metadata, so it needs `.meta`.
 *
 * An h3 is smaller than body text on purpose. It sits above dense rows and
 * lists - a milestone label, a phase card's title - where the job is to name the
 * block, not to compete with the h2 above it. At body size and 700 it read as a
 * bold paragraph that happened to start a section.
 *
 * `level` picks the element and `size` picks the step, defaulting to the step
 * its level implies; an h1 that is not the hero says `size="heading"` instead
 * of inventing a class, so "this is an h2" and "this looks like a heading"
 * cannot drift apart.
 *
 * Colour is inherited, not set — with one exception. Every surface already
 * declares its ink (`text-ink` on paper, `text-paper` on the navy hero), and a
 * heading that asserted `text-ink` would need an override on exactly the surface
 * that does not use it. `size="label"` is the exception: `.meta` is a recipe,
 * and its ink-muted is part of what makes it a label rather than a title. Those
 * headings are captions that happen to be structural, so the colour travels with
 * the size.
 */

export type HeadingSize = "display" | "heading" | "sub" | "label";
export type HeadingLevel = 1 | 2 | 3 | 4;

const SIZES: Record<HeadingSize, string> = {
  display: "font-display text-display font-semibold",
  heading: "font-display text-heading font-semibold",
  sub: "text-control font-semibold",
  // The caps line, as a heading: "Runs recorded", "Choosing", "Sliders". These
  // are 11px caps with letterspacing, so they must be `.meta` and cannot be
  // spelled out without re-inventing it. `.meta` also carries the one colour any
  // heading sets - see the note on colour above.
  label: "meta",
};

const DEFAULT_SIZE: Record<HeadingLevel, HeadingSize> = {
  1: "display",
  2: "heading",
  3: "sub",
  4: "sub",
};

export function Heading({
  level,
  size,
  id,
  className,
  style,
  tabIndex,
  children,
}: {
  level: HeadingLevel;
  size?: HeadingSize;
  id?: string;
  className?: string;
  /** The landing hero staggers its two fade-ins; nothing else passes a style. */
  style?: CSSProperties;
  /** `-1` when the heading is a programmatic focus target (the next quiz question). */
  tabIndex?: number;
  children: ReactNode;
}) {
  const Tag = `h${level}` as "h1" | "h2" | "h3" | "h4";
  return (
    <Tag
      id={id}
      tabIndex={tabIndex}
      className={cx(SIZES[size ?? DEFAULT_SIZE[level]], className)}
      style={style}
    >
      {children}
    </Tag>
  );
}

/**
 * The header block: an optional caps eyebrow, the heading, an optional figure
 * or date on the same baseline, and an optional lede.
 *
 * `/roadmap` and `/changelog` both open with eyebrow + h1 + lede, and their
 * month and milestone headings pair a title with a `.meta` figure to the right;
 * the landing page's two sections do the same with an eyebrow. Four layouts,
 * one shape, so the three pages open the same way.
 */
export function SectionIntro({
  eyebrow,
  title,
  lede,
  ledeClassName,
  trailing,
  level = 2,
  size,
  id,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  lede?: ReactNode;
  /** Measure limit for the lede (`max-w-[54ch]`), not for the block. */
  ledeClassName?: string;
  /** A range, a count or a date, set in `.meta` on the title's baseline. */
  trailing?: ReactNode;
  level?: HeadingLevel;
  size?: HeadingSize;
  id?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <div className="min-w-0">
          {eyebrow && <p className="meta text-cerulean-800">{eyebrow}</p>}
          <Heading level={level} size={size} id={id} className={eyebrow ? "mt-1" : undefined}>
            {title}
          </Heading>
        </div>
        {trailing && <p className="meta">{trailing}</p>}
      </div>
      {lede && <p className={cx("mt-2 text-body leading-relaxed text-ink-soft", ledeClassName)}>{lede}</p>}
    </div>
  );
}
