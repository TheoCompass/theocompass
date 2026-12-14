"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DIALOG_BUTTON } from "../../_components/_Dialog";
import { unlockRoadmap } from "../../../../lib/api";
import { isCodeRefused } from "../../../../lib/http";

const FORM_ID = "roadmap-unlock-form";

/**
 * The moderator gate.
 *
 * The code is checked by the worker (`POST /api/roadmap/unlock`), not in the
 * browser, so a wrong code fails for the same reason a wrong PATCH fails. It is
 * a speed bump rather than authentication — it protects the roadmap statuses
 * and nothing else — but a client-only check would have been no bump at all,
 * since the PATCH endpoint would still accept anything.
 */
export function ModUnlockDialog({
  open,
  onClose,
  onUnlocked,
}: {
  open: boolean;
  onClose: () => void;
  onUnlocked: (code: string) => void;
}) {
  const t = useTranslations("roadmap");
  const common = useTranslations("common");
  const a11y = useTranslations("a11y");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setCode("");
    setError(null);
    setBusy(false);
  }, [open]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const candidate = code.trim();
    if (!candidate || busy) return;

    setBusy(true);
    setError(null);
    try {
      await unlockRoadmap(candidate);
      onUnlocked(candidate);
      onClose();
    } catch (err) {
      setError(
        isCodeRefused(err)
          ? t("mod_code_rejected")
          : err instanceof Error
            ? err.message
            : t("mod_api_unreachable")
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      eyebrow={common("moderator")}
      title={a11y("unlock_status_editing")}
      initialFocusRef={inputRef}
      footer={
        <>
          <button type="button" onClick={onClose} className={DIALOG_BUTTON.quiet}>
            {common("cancel")}
          </button>
          <button type="submit" form={FORM_ID} disabled={busy || !code.trim()} className={DIALOG_BUTTON.primary}>
            {busy ? common("checking") : common("unlock")}
          </button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit}>
        <p>
          {t("mod_notice")}
        </p>

        <label
          htmlFor="roadmap-mod-code"
          className="mt-3 block meta text-ink-muted"
        >
          {common("access_code")}
        </label>
        <input
          ref={inputRef}
          id="roadmap-mod-code"
          type="password"
          autoComplete="off"
          data-form-type="other"
          placeholder={common("enter_code")}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          className="field mt-1.5 w-full bg-paper-raised px-2.5 py-1.5 text-body text-ink placeholder:text-ink-muted"
        />

        {error && (
          <p role="alert" className="mt-2 text-meta leading-snug text-punch-ink">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
