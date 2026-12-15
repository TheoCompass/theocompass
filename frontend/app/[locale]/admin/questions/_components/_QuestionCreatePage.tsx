"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { forgetModCode, rememberModCode, useModCode } from "../../../../../lib/mod-code";
import { useHydrated } from "../../../../../lib/use-hydrated";
import { fetchQuestions } from "../_api";
import { CODE_REFUSED_MESSAGE, isCodeRefused } from "../../../../../lib/http";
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
  const code = useModCode();
  const hydrated = useHydrated();
  const [categories, setCategories] = useState<string[] | null>(null);
  const [gateBusy, setGateBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (adminCode: string) => {
    try {
      const response = await fetchQuestions(adminCode, "all", 1);
      setCategories(response.categories);
      setError(null);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Could not load the categories.";
      if (isCodeRefused(caught)) {
        forgetModCode();
        setCategories(null);
        setError(CODE_REFUSED_MESSAGE);
      } else {
        setError(message);
      }
    }
  }, []);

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

  // Still deciding: before hydration, or loading the category list behind the
  // gate. An unlock in flight keeps the gate up (busy) instead of this splash.
  const booting =
    !hydrated ||
    (code !== null && categories === null && error === null && !gateBusy);

  function unlock(nextCode: string) {
    setGateBusy(true);
    rememberModCode(nextCode);
  }

  function lock() {
    forgetModCode();
    setCategories(null);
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
        title="New question"
        lede="Unlocking opens the question form. A new question starts with two options and scoring at zero on every axis, so it waits in the needs-scoring queue until its scores are filled in."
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
        <main id="main-content" tabIndex={-1} className="py-10 md:py-12">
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
