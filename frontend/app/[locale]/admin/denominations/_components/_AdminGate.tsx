"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
import { Button } from "../../../_components/_Button";
import { SectionIntro } from "../../../_components/_Heading";

/**
 * The moderator gate, shared by the list and the editor.
 *
 * Same shape as the roadmap and feedback gates: the code unlocks the surface for
 * the session, the worker is still the thing that checks it, and a refused code
 * comes back as `CODE_REFUSED` rather than a generic network error.
 */
export function AdminGate({
  title,
  lede,
  onSubmit,
  busy,
  error,
}: {
  title: string;
  lede: string;
  onSubmit: (code: string) => void;
  busy: boolean;
  error: string | null;
}) {
  const [code, setCode] = useState("");

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-md px-5 py-12 md:py-16">
      <SectionIntro level={1} size="heading" eyebrow="Moderator" title={title} lede={lede} />

      <form
        className="mt-6"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = code.trim();
          if (trimmed !== "") onSubmit(trimmed);
        }}
      >
        <label className="meta block" htmlFor="admin-code">
          Moderator code
        </label>
        <div className="mt-1.5 flex items-center gap-2">
          <input
            id="admin-code"
            name="admin-code"
            type="password"
            autoComplete="current-password"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className="field min-w-0 flex-1 bg-paper px-3 py-2 text-body text-ink"
          />
          <Button type="submit" size="sm" disabled={busy || code.trim() === ""}>
            <Lock aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
            {busy ? "Checking" : "Unlock"}
          </Button>
        </div>
      </form>

      {error !== null && (
        <p role="alert" className="mt-3 text-meta leading-snug font-medium text-punch-ink">
          {error}
        </p>
      )}

      {process.env.NODE_ENV === "development" && (
        <p className="mt-4 text-meta leading-snug text-ink-muted">
          Local dev: the worker falls back to <code className="text-ink">mod</code> when{" "}
          <code className="text-ink">ADMIN_CODE</code> is unset.
        </p>
      )}
    </main>
  );
}
