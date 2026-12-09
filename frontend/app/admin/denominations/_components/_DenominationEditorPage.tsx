"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { forgetModCode, readModCode, rememberModCode } from "../../../../lib/mod-code";
import {
  CODE_REFUSED,
  fetchDenomination,
  type DenominationDetail,
} from "../_api";
import { AdminGate } from "./_AdminGate";
import { DenominationEditor } from "./_DenominationEditor";

/**
 * Loads one denomination behind the moderator code and hands it to the editor.
 *
 * The worker is the only thing that reads D1; this page just decides between the
 * gate, a load error and the form. A 401 locks the page back to the gate instead
 * of showing an empty form that would fail on save.
 */
export function DenominationEditorPage({ id }: { id: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [detail, setDetail] = useState<DenominationDetail["data"] | null>(null);
  const [booting, setBooting] = useState(true);
  const [gateBusy, setGateBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (adminCode: string) => {
      setError(null);
      try {
        const response = await fetchDenomination(adminCode, id);
        setDetail(response.data);
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : "Could not load the record.";
        if (message === CODE_REFUSED) {
          forgetModCode();
          setCode(null);
          setDetail(null);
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
    setDetail(null);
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
        lede="Unlocking opens this record and every question it answers, each row picking from the same option list the CSV export validates against."
        onSubmit={unlock}
        busy={gateBusy}
        error={error}
      />
    );
  }

  if (detail === null) {
    return (
      <>
        <ModHeader unlocked onLock={lock} />
        <main className="py-10 md:py-12">
          <Container width="reading">
            <p role="alert" className="text-body leading-relaxed text-punch-ink">
              {error ?? `Denomination ${id} was not found.`}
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

  return <DenominationEditor detail={detail} code={code} onLock={lock} />;
}
