"use client";

import { useCallback, useEffect, useState } from "react";
import { Breadcrumbs } from "../../../_components/_Breadcrumbs";
import { Button } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import { forgetModCode, readModCode, rememberModCode } from "../../../../../lib/mod-code";
import {
  CODE_REFUSED,
  fetchDenomination,
  type DenominationDetail,
} from "../_api";
import { AdminGate } from "./_AdminGate";
import { DenominationEditor } from "./_DenominationEditor";
import { DenominationMatrixPage } from "./_DenominationMatrixPage";
import { DenominationTabs, type DenominationTab } from "./_DenominationTabs";

/**
 * Loads one denomination behind the moderator code and hands it to the editor.
 *
 * The worker is the only thing that reads D1; this page just decides between the
 * gate, a load error and the form. A 401 locks the page back to the gate instead
 * of showing an empty form that would fail on save.
 */
export function DenominationEditorPage({
  id,
  tab = "record",
  backHref,
}: {
  id: string;
  tab?: DenominationTab;
  /** The filtered list the record was opened from, already validated by the route. */
  backHref?: string;
}) {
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
        <ModHeader unlocked onLock={lock} section="Denomination" width="reading" />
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

  if (tab === "matrix") {
    return (
      <>
        <ModHeader unlocked onLock={lock} section="Matrix" />
        <main className="py-10 md:py-12">
          <Container width="page">
            <Breadcrumbs
              items={[
                { href: "/admin", label: "Moderator" },
                { href: backHref ?? "/admin/denominations", label: "Denominations" },
                { href: `/admin/denominations/${encodeURIComponent(id)}`, label: id },
                { label: "Matrix" },
              ]}
            />
            <div className="mt-6 flex flex-wrap items-baseline justify-between gap-3">
              <SectionIntro
                level={1}
                size="heading"
                eyebrow="Moderator"
                title={id}
                lede="Rows are denominations, columns are questions. Edits are checked server-side against each question's option list before anything is written."
                trailing="Matrix"
              />
            </div>
            <DenominationTabs id={id} tab="matrix" />
            <DenominationMatrixPage code={code} onLock={lock} denomination={id} />
          </Container>
        </main>
      </>
    );
  }

  return (
    <DenominationEditor
      detail={detail}
      code={code}
      onLock={lock}
      tabs={<DenominationTabs id={id} tab="record" />}
      backHref={backHref}
    />
  );
}
