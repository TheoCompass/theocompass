/**
 * The class joiner.
 *
 * The app has no `clsx` dependency and does not need one: every recipe here
 * joins a handful of strings, some of them conditional. It lives in its own
 * module so a component that only joins classes (`_Heading`, `_Section`) does
 * not drag the button's icons and `next/link` into its import graph; `_Button`
 * re-exports it, so every existing call site keeps working.
 */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
