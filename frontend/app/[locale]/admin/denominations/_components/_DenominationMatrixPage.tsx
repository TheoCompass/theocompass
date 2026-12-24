"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "../../../../../i18n/navigation";
import { useSearchParams } from "next/navigation";
import { Breadcrumbs } from "../../../_components/_Breadcrumbs";
import { Button } from "../../../_components/_Button";
import { Container } from "../../../_components/_Container";
import { SectionIntro } from "../../../_components/_Heading";
import { ModHeader } from "../../../mod/feedback/_components/_ModHeader";
import {
  UNSAVED_CHANGES_MESSAGE,
  useUnsavedChanges,
} from "../../_components/_useUnsavedChanges";
import { forgetModCode, readModCode, rememberModCode } from "../../../../../lib/mod-code";
import { isCodeRefused } from "../../../../../lib/http";
import {
  MatrixRuleErrors,
  fetchDenominationMatrix,
  saveDenominationMatrix,
  type MatrixCellError,
  type MatrixFilter,
  type MatrixPayload,
} from "../_api";
import { AdminGate } from "./_AdminGate";
import { DenominationMatrix, matrixSignature } from "./_DenominationMatrix";
import {
  filterFromParams,
  filterSearchParams,
  sameFilter,
  saveMessageOf,
} from "./_denominationMatrixPageModel";
import { DenominationMatrixToolbar } from "./_DenominationMatrixToolbar";
export function DenominationMatrixPage({
  code: fixedCode,
  onLock,
  denomination = "",
  onDirtyChange,
}: {
  code?: string;
  onLock?: () => void;
  denomination?: string;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [code, setCode] = useState<string | null>(fixedCode ?? null);
  const [booting, setBooting] = useState(fixedCode === undefined);
  const [gateBusy, setGateBusy] = useState(false);
  const [filter, setFilter] = useState<MatrixFilter>(() =>
    filterFromParams(searchParams, denomination),
  );
  const [data, setData] = useState<MatrixPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<MatrixCellError[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState(() => filterFromParams(searchParams, denomination).name);
  const [textDraft, setTextDraft] = useState(() => filterFromParams(searchParams, denomination).qtext);
  const [pendingChanges, setPendingChanges] = useState(0);
  const dirty = pendingChanges > 0;
  useUnsavedChanges(dirty);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (fixedCode !== undefined) {
      setCode(fixedCode);
      setBooting(false);
      return;
    }
    const stored = readModCode();
    if (stored === null) {
      setBooting(false);
      return;
    }
    setCode(stored);
    setBooting(false);
  }, [fixedCode]);
  const lock = useCallback(() => {
    forgetModCode();
    setCode(null);
    setData(null);
    setError(null);
    onLock?.();
  }, [onLock]);
  const load = useCallback(
    async (adminCode: string, nextFilter: MatrixFilter) => {
      setLoading(true);
      setError(null);
      try {
        const payload = await fetchDenominationMatrix(adminCode, nextFilter);
        setData(payload);
      } catch (caught) {
        const text = caught instanceof Error ? caught.message : "Could not load the matrix.";
        if (isCodeRefused(caught)) {
          lock();
          return;
        }
        setError(text);
      } finally {
        setLoading(false);
      }
    },
    [lock],
  );
  useEffect(() => {
    if (code === null) return;
    void load(code, filter);
  }, [code, filter, load]);
  useEffect(() => {
    const next = filterFromParams(searchParams, denomination);
    setFilter((current) => (sameFilter(current, next) ? current : next));
    setNameDraft(next.name);
    setTextDraft(next.qtext);
  }, [searchParams, denomination]);
  function pushFilter(next: MatrixFilter) {
    const params = filterSearchParams(searchParams, next);
    router.replace(pathname + "?" + params.toString(), { scroll: false });
  }
  function updateFilter(patch: Partial<MatrixFilter>) {
    const next = { ...filter, ...patch };
    if (dirty && !window.confirm(UNSAVED_CHANGES_MESSAGE)) return;
    setFilter(next);
    pushFilter(next);
  }
  async function save(changes: Parameters<typeof saveDenominationMatrix>[1]) {
    if (code === null || loading || error !== null) return;
    setSaving(true);
    setErrors([]);
    setMessage(null);
    try {
      const result = await saveDenominationMatrix(code, changes, filter);
      setMessage(saveMessageOf(result.updated, result.warnings.length));
      await load(code, filter);
    } catch (caught) {
      const text = caught instanceof Error ? caught.message : "The save failed.";
      if (isCodeRefused(caught)) {
        lock();
        return;
      }
      if (caught instanceof MatrixRuleErrors) {
        setErrors(caught.errors);
        setMessage(text);
      } else {
        setMessage(text);
      }
    } finally {
      setSaving(false);
    }
  }
  function unlock(nextCode: string) {
    setGateBusy(true);
    rememberModCode(nextCode);
    setCode(nextCode);
    void load(nextCode, filter).finally(() => setGateBusy(false));
  }
  const families = useMemo(() => data?.families ?? [], [data]);
  const categories = useMemo(() => data?.categories ?? [], [data]);
  const stale = data !== null && (loading || error !== null);
  const matrixBody = (
    <>
      <DenominationMatrixToolbar
        filter={filter}
        families={families}
        categories={categories}
        nameDraft={nameDraft}
        textDraft={textDraft}
        onNameDraft={setNameDraft}
        onTextDraft={setTextDraft}
        onUpdateFilter={updateFilter}
      />
      {message !== null && (
        <p className="mt-3 text-meta leading-snug text-ink-soft" aria-live="polite">
          {message}
        </p>
      )}
      {error !== null && data !== null && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-3 rounded-card border border-punch-200 bg-punch-50 px-3 py-2"
        >
          <p className="min-w-0 flex-1 text-meta leading-snug text-punch-ink">
            {error} The matrix below is from the previous filter, so it is locked.
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={() => {
              if (code !== null) void load(code, filter);
            }}
          >
            Retry
          </Button>
        </div>
      )}
      {loading && data === null ? (
        <p className="meta mt-6">Loading&hellip;</p>
      ) : data === null ? (
        <div role="alert" className="mt-6">
          <p className="text-body leading-relaxed text-punch-ink">
            {error ?? "Could not load the matrix."}
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="mt-3"
            disabled={loading}
            onClick={() => {
              if (code !== null) void load(code, filter);
            }}
          >
            Retry
          </Button>
        </div>
      ) : (
        <DenominationMatrix
          key={matrixSignature(data.rows, data.columns, data.cells)}
          mode="edit"
          rows={data.rows}
          columns={data.columns}
          cells={data.cells}
          options={data.options}
          filter={data.filter}
          saving={saving}
          stale={stale}
          errors={errors}
          warnings={data.warnings}
          onSave={save}
          onPendingChange={setPendingChanges}
        />
      )}
      {loading && data !== null && <p className="meta mt-3">Refreshing&hellip;</p>}
    </>
  );
  if (booting) {
    return <p className="meta">Unlocking&hellip;</p>;
  }
  if (fixedCode === undefined && code === null) {
    return (
      <AdminGate
        title="Denomination matrix"
        lede="Unlocking opens every denomination against the filtered questions. One cell is an answer, a certainty and a tolerance."
        onSubmit={unlock}
        busy={gateBusy}
        error={error}
      />
    );
  }
  if (fixedCode !== undefined) {
    return matrixBody;
  }
  return (
    <>
      <ModHeader unlocked onLock={lock} section="Matrix" dirty={dirty} />
      <main id="main-content" tabIndex={-1} className="py-10 md:py-12">
        <Container width="page">
          <Breadcrumbs
            items={[
              { href: "/admin", label: "Moderator" },
              { href: "/admin/denominations", label: "Denominations" },
              { label: "Matrix" },
            ]}
          />
          <div className="mt-6">
            <SectionIntro
              level={1}
              size="heading"
              eyebrow="Moderator"
              title="Denomination matrix"
              lede="Rows are denominations, columns are questions. Bulk answers are edited here; record-level fields stay on each denomination's page."
            />
            {matrixBody}
          </div>
        </Container>
      </main>
    </>
  );
}
