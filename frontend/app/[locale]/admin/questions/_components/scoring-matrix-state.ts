"use client";
import { useState } from "react";
import { forgetModCode } from "../../../../../lib/mod-code";
import { isCodeRefused } from "../../../../../lib/http";
import { RuleErrors, type RuleFinding } from "../_api";
function messageOf(caught: unknown): string {
  return caught instanceof Error ? caught.message : "The request failed.";
}
export function useScoringStatus(onLock: () => void) {
  const [saving, setSaving] = useState(false);
  const [serverErrors, setServerErrors] = useState<RuleFinding[]>([]);
  const [serverWarnings, setServerWarnings] = useState<RuleFinding[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  function clearStatus(): void {
    setServerErrors([]);
    setServerWarnings([]);
    setError(null);
    setNotice(null);
  }
  function reportFailure(caught: unknown): void {
    if (caught instanceof RuleErrors) {
      setServerErrors(caught.errors);
      setServerWarnings(caught.warnings);
      return;
    }
    const message = messageOf(caught);
    if (isCodeRefused(caught)) {
      forgetModCode();
      onLock();
      return;
    }
    setError(message);
  }
  return {
    saving,
    setSaving,
    serverErrors,
    serverWarnings,
    setServerWarnings,
    error,
    notice,
    setNotice,
    clearStatus,
    reportFailure,
  };
}
export function usePasteState() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [findings, setFindings] = useState<RuleFinding[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  function changeText(value: string): void {
    setText(value);
    setFindings([]);
    setNotice(null);
  }
  function clear(): void {
    setText("");
    setFindings([]);
    setNotice(null);
  }
  function fail(next: RuleFinding[]): void {
    setFindings(next);
    setNotice(null);
  }
  function succeed(message: string): void {
    setFindings([]);
    setNotice(message);
  }
  return { open, setOpen, text, changeText, clear, findings, notice, fail, succeed };
}
