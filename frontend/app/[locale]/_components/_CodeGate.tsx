"use client";
import type { ReactNode, RefObject } from "react";
import { Lock } from "lucide-react";
import { cx } from "./_cx";
import { Button } from "./_Button";
export const MODERATOR_CODE_LABEL = "Moderator code";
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
  className?: string;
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
