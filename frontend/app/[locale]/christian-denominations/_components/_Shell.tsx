"use client";

import type { ReactNode } from "react";
import { Container, type ContainerWidth } from "../../_components/_Container";

/**
 * The quiz's page shell: `<main>` plus the shared column.
 *
 * The width set moved to `_components/_Container` when the marketing pages
 * adopted it, so both halves of the site pick widths from one place. This module
 * stays as the quiz's import path — `WIDTHS` and `SHELL_GUTTERS` are imported
 * directly by the results surfaces — and keeps the two things that are specific
 * to the quiz: the `main` landmark with `id="main-content"` for the skip link,
 * and the flex growth that keeps the footer down.
 */
export {
  WIDTHS,
  SHELL_GUTTERS,
  type ContainerWidth as ShellWidth,
} from "../../_components/_Container";

export function Shell({
  children,
  width = "page",
  className = "",
}: {
  children: ReactNode;
  width?: ContainerWidth;
  className?: string;
}) {
  return (
    <Container
      as="main"
      id="main-content"
      width={width}
      className={`flex w-full flex-grow flex-col ${className}`}
    >
      {children}
    </Container>
  );
}

