import type { CSSProperties, ReactNode } from "react";
import { cx } from "./_cx";
export type HeadingSize = "display" | "heading" | "sub" | "label";
export type HeadingLevel = 1 | 2 | 3 | 4;
const SIZES: Record<HeadingSize, string> = {
  display: "font-display text-display font-semibold",
  heading: "font-display text-heading font-semibold",
  sub: "text-control font-semibold",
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
  style?: CSSProperties;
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
  ledeClassName?: string;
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
          {eyebrow && (
            <p className="meta flex items-center gap-2 text-cerulean-800">
              <span aria-hidden="true" className="h-px w-4 shrink-0 bg-accent" />
              {eyebrow}
            </p>
          )}
          <Heading level={level} size={size} id={id} className={eyebrow ? "mt-1.5 text-balance" : "text-balance"}>
            {title}
          </Heading>
        </div>
        {trailing && <p className="meta">{trailing}</p>}
      </div>
      {lede && <p className={cx("mt-2.5 max-w-[62ch] text-body leading-relaxed text-ink-soft", ledeClassName)}>{lede}</p>}
    </div>
  );
}
