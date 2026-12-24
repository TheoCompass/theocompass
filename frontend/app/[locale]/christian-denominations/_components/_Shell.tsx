"use client";
import type { ReactNode } from "react";
import { Container, type ContainerWidth } from "../../_components/_Container";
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
