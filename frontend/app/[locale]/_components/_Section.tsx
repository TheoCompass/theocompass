import type { ReactNode } from "react";
import { cx } from "./_cx";
import { Container, type ContainerWidth } from "./_Container";
export function Section({
  id,
  labelledBy,
  width = "article",
  className,
  children,
}: {
  id?: string;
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
