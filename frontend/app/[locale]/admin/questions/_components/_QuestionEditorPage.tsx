"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { forgetModCode, rememberModCode, useModCode } from "../../../../../lib/mod-code";
import { useHydrated } from "../../../../../lib/use-hydrated";
import { fetchQuestion, type QuestionRecordView } from "../_api";
import { CODE_REFUSED_MESSAGE, isCodeRefused } from "../../../../../lib/http";
import { AdminGate } from "../../denominations/_components/_AdminGate";
import { QuestionEditor } from "./_QuestionEditor";

/**
 * Loads one question behind the moderator code and hands it to the editor.
 *
 * Same split as the denomination page: the worker owns D1, this page chooses
 * between the gate, a load error and the form, and a 401 locks back to the gate
 * instead of showing a form whose save would fail.
 */
export function QuestionEditorPage({
  id,
  mode = "edit",
  backHref,
}: {
  id: string;
  mode?: "edit" | "view";
  /** The filtered list the record was opened from, already validated by the route. */
  backHref?: string;
}) {
  const code = useModCode();
  const hydrated = useHydrated();
  const [record, setRecord] = useState<QuestionRecordView | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [gateBusy, setGateBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (adminCode: string) => {
      try {
        const response = await fetchQuestion(adminCode, id);
        setRecord(response.record);
        setCategories(response.categories);
        setError(null);
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : "Could not load the question.";
        if (isCodeRefused(caught)) {
          forgetModCode();
          setRecord(null);
          setError(CODE_REFUSED_MESSAGE);
        } else {
          setError(message);
        }
      }
    },
    [id],
  );

  // One load per code: the stored code once hydration finishes, then each unlock.
  // The effect cleanup drops the gate spinner of a load that was superseded.
  useEffect(() => {
    if (!hydrated || code === null) return;
    let cancelled = false;
    void (async () => {
      await load(code);
      if (!cancelled) setGateBusy(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated, code, load]);

  // Still deciding: before hydration, or loading the first record behind the
  // gate. An unlock in flight keeps the gate up (busy) instead of this splash.
  const booting =
    !hydrated ||
    (code !== null && record === null && error === null && !gateBusy);

  function unlock(nextCode: string) {
    setGateBusy(true);
    rememberModCode(nextCode);
  }

  function lock() {
    forgetModCode();
    setRecord(null);
    setError(null);
  }

  if (booting) {
    return (
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-md px-5 py-12 md:py-16">
        <p className="meta">Unlocking&hellip;</p>
      </main>
    );
  }

  if (code === null) {
    return (
      <AdminGate
        title={id}
        lede="Unlocking opens this question, its answer options, its hidden-dimensions row and one 12-axis scoring matrix. The matrix saves the whole question in one write."
        onSubmit={unlock}
        busy={gateBusy}
        error={error}
      />
    );
  }

  if (record === null) {
    return (
      <>
        <ModHeader unlocked onLock={lock} section="Question" width="reading" />
        <main id="main-content" tabIndex={-1} className="py-10 md:py-12">
          <Container width="reading">
            <p role="alert" className="text-body leading-relaxed text-punch-ink">
              {error ?? `Question ${id} was not found.`}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button size="sm" onClick={() => void load(code)}>
                Try again
              </Button>
              <Button variant="secondary" size="sm" onClick={lock}>
                Lock
              </Button>
            </div>
          </Container>
        </main>
      </>
    );
  }

  return (
    <QuestionEditor
      code={code}
      initial={record}
      categories={categories}
      onLock={lock}
      mode={mode}
      backHref={backHref}
    />
  );
}
