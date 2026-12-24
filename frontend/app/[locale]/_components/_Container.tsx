import type { ReactNode } from "react";
import { cx } from "./_cx";
export const WIDTHS = {
  page: "max-w-[84rem]",
  reading: "max-w-[64rem]",
  prose: "max-w-[46rem]",
  article: "max-w-3xl",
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
  gutter?: string;
  as?: "div" | "main" | "section" | "footer" | "header";
  id?: string;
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
