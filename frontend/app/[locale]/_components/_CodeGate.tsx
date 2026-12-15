"use client";

import type { ReactNode, RefObject } from "react";
import { Lock } from "lucide-react";
import { cx } from "./_cx";
import { Button } from "./_Button";

/**
 * The moderator gate, shared by every surface that asks for a code.
 *
 * There were four hand-written copies of the same field: two labels, two
 * autocomplete policies, two button treatments and no busy state on the input.
 * This module owns the policy — one label, one autocomplete, disabled and
 * dimmed while the worker is checking — so a new gate cannot drift.
 */
export const MODERATOR_CODE_LABEL = "Moderator code";

/** Browser password managers may offer a saved moderator code here. */
const AUTOCOMPLETE = "current-password";

export function CodeGateField({
  id,
  value,
  onChange,
  busy,
  inputRef,
  className = "mt-1.5 flex items-center gap-2",
  children,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  busy: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  /** Classes for the row that holds the input and the submit button. */
  className?: string;
  /** The submit button. A dialog can leave this out and put it in its footer. */
  children?: ReactNode;
}) {
  return (
    <>
      <label className="meta block" htmlFor={id}>
        {MODERATOR_CODE_LABEL}
      </label>
      <div className={className}>
        <input
          ref={inputRef}
          id={id}
          type="password"
          autoComplete={AUTOCOMPLETE}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={busy}
          className="field min-w-0 flex-1 bg-paper px-3 py-2 text-body text-ink disabled:opacity-60"
        />
        {children}
      </div>
    </>
  );
}

export function CodeGateSubmit({
  busy,
  disabled,
  form,
  size = "sm",
  className,
}: {
  busy: boolean;
  disabled?: boolean;
  /** Associates a footer button with the field's form. */
  form?: string;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <Button
      type="submit"
      form={form}
      size={size}
      icon={Lock}
      loading={busy}
      disabled={disabled || busy}
      className={cx("shrink-0", className)}
    >
      {busy ? "Checking…" : "Unlock"}
    </Button>
  );
}
