import type { ReactNode } from "react";
import { cx } from "./_cx";
import { Container, type ContainerWidth } from "./_Container";

/**
 * A full-width band.
 *
 * Every band on the site is `bg-paper` with a hairline at its foot: the landing
 * page stacks them, and `/roadmap`'s grouped sections wanted the same rhythm. One
 * recipe: the ground, a rule at the bottom, the vertical padding every band on
 * the site already used (3 on a phone, 4 from `sm` up), and the shared column
 * inside it — so a band owns the space, and `Container` owns the gutters and the
 * width.
 *
 * There used to be a `tone="raised"` variant, for a band that had to separate two
 * blocks which would otherwise read as one. The landing page's beta accordion was
 * its only caller, so the alternation went out with that section: a band in a
 * different colour from its neighbours reads as a different kind of thing, which
 * is the opposite of what a page of one argument wants.
 */
export function Section({
  id,
  labelledBy,
  width = "article",
  className,
  children,
}: {
  id?: string;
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
        "w-full border-b border-rule bg-paper py-12 md:py-16",
        className,
      )}
    >
      <Container width={width}>{children}</Container>
    </section>
  );
}

