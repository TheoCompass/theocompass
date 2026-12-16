"use client";

import { useState } from "react";
import { CodeGateField, CodeGateSubmit } from "../../../_components/_CodeGate";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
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
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <ModHeader unlocked={false} />
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-md flex-1 px-5 py-12 md:py-16">
        <SectionIntro level={1} size="heading" eyebrow="Moderator" title={title} lede={lede} />

        <form
          className="mt-6"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = code.trim();
            if (trimmed !== "") onSubmit(trimmed);
          }}
        >
          <CodeGateField id="admin-code" value={code} onChange={setCode} busy={busy}>
            <CodeGateSubmit busy={busy} disabled={code.trim() === ""} />
          </CodeGateField>
        </form>

        {error !== null && (
          <p role="alert" className="mt-3 text-meta leading-snug font-medium text-punch-ink">
            {error}
          </p>
        )}

        {process.env.NODE_ENV === "development" && (
          <p className="mt-4 text-meta leading-snug text-ink-muted">
            Local dev only: the code is <code className="text-ink">mod</code> until{" "}
            <code className="text-ink">ADMIN_CODE</code> is set.
          </p>
        )}
      </main>
    </div>
  );
}
