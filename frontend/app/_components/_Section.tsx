import type { ReactNode } from "react";
import { cx } from "./_cx";

/**
 * A full-width band.
 *
 * The landing page alternates `bg-paper` and `bg-paper-raised` with a hairline
 * between them, and `/roadmap`'s grouped sections wanted the same rhythm. One
 * recipe: the ground, a rule at the bottom, and the vertical padding every band
 * on the site already used (3 on a phone, 4 from `sm` up) so two sections
 * cannot be 48px and 56px apart for no reason.
 *
 * `tone` is the alternation, not decoration: a raised band is what separates
 * two blocks that would otherwise read as one.
 */
export function Section({
  id,
  tone = "paper",
  labelledBy,
  className,
  children,
}: {
  id?: string;
  tone?: "paper" | "raised";
  /** For a band whose heading is not a visible child, e.g. a milestone group. */
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={cx(
        "w-full border-b border-rule px-4 py-12 md:px-6 md:py-16",
        tone === "raised" ? "bg-paper-raised" : "bg-paper",
        className,
      )}
    >
      {children}
    </section>
  );
}
