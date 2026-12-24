"use client";
import { useState } from "react";
import { CodeGateField, CodeGateSubmit } from "../../../_components/_CodeGate";
import { SectionIntro } from "../../../_components/_Heading";
export function Gate({
  onSubmit,
  busy,
  error,
}: {
  onSubmit: (code: string) => void;
  busy: boolean;
  error: string | null;
}) {
  const [code, setCode] = useState("");
  return (
    <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-md px-5 py-12 md:py-16">
      <SectionIntro
        level={1}
        size="heading"
        eyebrow="Moderator"
        title="The feedback queue"
        lede="The notes left at the end of a quiz, newest first, with the rating and the match they were about. Same code as the roadmap."
      />

      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit(code.trim());
        }}
        className="mt-6"
      >
        <CodeGateField id="mod-code" value={code} onChange={setCode} busy={busy}>
          <CodeGateSubmit busy={busy} disabled={!code.trim()} />
        </CodeGateField>
      </form>

      {error && (
        <p role="alert" className="mt-3 text-meta leading-snug font-medium text-punch-ink">
          {error}
        </p>
      )}

      {process.env.NODE_ENV === "development" && (
        <p className="mt-4 text-meta text-ink-muted">
          Local dev only: the code is <code className="text-ink-soft">mod</code> until{" "}
          <code className="text-ink-soft">ADMIN_CODE</code> is set.
        </p>
      )}

      <p className="mt-8 border-t border-rule pt-3 text-meta leading-relaxed text-ink-muted">
        This page is a speed bump, not authentication: the code keeps a stranger out of the queue,
        and nothing here is personal data. It lasts for this tab, and the roadmap accepts the same
        one.
      </p>
    </main>
  );
}
