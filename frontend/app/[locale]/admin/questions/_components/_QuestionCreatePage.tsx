"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { forgetModCode, readModCode, rememberModCode } from "../../../../../lib/mod-code";
import { CODE_REFUSED, fetchQuestions } from "../_api";
import { AdminGate } from "../../denominations/_components/_AdminGate";
import { QuestionEditor } from "./_QuestionEditor";

/**
 * The create form behind the moderator code.
 *
 * The known categories come from the list payload (a DISTINCT over
 * questions.category_code in the worker), so the select can only offer codes
 * validateQuestion will accept. One row is fetched to carry the category set —
 * the list's real page size is capped at 200, so asking for 1 is cheap.
 */
export function QuestionCreatePage() {
  const [code, setCode] = useState<string | null>(null);
  const [categories, setCategories] = useState<string[] | null>(null);
  const [booting, setBooting] = useState(true);
  const [gateBusy, setGateBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (adminCode: string) => {
    setError(null);
    try {
      const response = await fetchQuestions(adminCode, "all", 1);
      setCategories(response.categories);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not load the categories.";
      if (message === CODE_REFUSED) {
        forgetModCode();
        setCode(null);
        setCategories(null);
        setError(CODE_REFUSED);
      } else {
        setError(message);
      }
    }
  }, []);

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
    setCategories(null);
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
        title="New question"
        lede="Unlocking opens the question form. A new question starts with two options and scoring at zero on every axis, so it waits in the needs-scoring queue until slice 3."
        onSubmit={unlock}
        busy={gateBusy}
        error={error}
      />
    );
  }

  if (categories === null) {
    return (
      <>
        <ModHeader unlocked onLock={lock} section="New question" width="reading" />
        <main className="py-10 md:py-12">
          <Container width="reading">
            <p role="alert" className="text-body leading-relaxed text-punch-ink">
              {error ?? "Could not load the category list."}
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

  return <QuestionEditor code={code} initial={null} categories={categories} onLock={lock} />;
}
