"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { forgetModCode, readModCode, rememberModCode } from "../../../../../lib/mod-code";
import { CODE_REFUSED, fetchQuestion, type QuestionRecordView } from "../_api";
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
  const [code, setCode] = useState<string | null>(null);
  const [record, setRecord] = useState<QuestionRecordView | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [booting, setBooting] = useState(true);
  const [gateBusy, setGateBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (adminCode: string) => {
      setError(null);
      try {
        const response = await fetchQuestion(adminCode, id);
        setRecord(response.record);
        setCategories(response.categories);
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : "Could not load the question.";
        if (message === CODE_REFUSED) {
          forgetModCode();
          setCode(null);
          setRecord(null);
          setError(CODE_REFUSED);
        } else {
          setError(message);
        }
      }
    },
    [id],
  );

  useEffect(() => {
    const stored = readModCode();
    if (stored === null) {
      setBooting(false);
      return;
    }
    setCode(stored);
    void load(stored).finally(() => setBooting(false));
  }, [load]);

  function unlock(nextCode: string) {
    setGateBusy(true);
    rememberModCode(nextCode);
    setCode(nextCode);
    void load(nextCode).finally(() => setGateBusy(false));
  }

  function lock() {
    forgetModCode();
    setCode(null);
    setRecord(null);
    setError(null);
  }

  if (booting) {
    return (
      <main className="mx-auto w-full max-w-md px-5 py-12 md:py-16">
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
        <main className="py-10 md:py-12">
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
