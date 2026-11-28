import type { ReactNode } from "react";
import { cx } from "./_cx";
import { Container, type ContainerWidth } from "./_Container";

/**
 * A full-width band.
 *
 * The landing page alternates `bg-paper` and `bg-paper-raised` with a hairline
 * between them, and `/roadmap`'s grouped sections wanted the same rhythm. One
 * recipe: the ground, a rule at the bottom, the vertical padding every band on
 * the site already used (3 on a phone, 4 from `sm` up), and the shared column
 * inside it — so a band owns the colour and the space, and `Container` owns the
 * gutters and the width.
 *
 * `tone` is the alternation, not decoration: a raised band is what separates two
 * blocks that would otherwise read as one.
 */
export function Section({
  id,
  tone = "paper",
  labelledBy,
  width = "article",
  className,
  children,
}: {
  id?: string;
  tone?: "paper" | "raised";
  /** For a band whose heading is not a visible child, e.g. a milestone group. */
  labelledBy?: string;
  width?: ContainerWidth;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={cx(
        "w-full border-b border-rule py-12 md:py-16",
        tone === "raised" ? "bg-paper-raised" : "bg-paper",
        className,
      )}
    >
      <Container width={width}>{children}</Container>
    </section>
  );
}

