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
  type MatrixFilterMode,
} from "../_api";
import { AdminGate } from "./_AdminGate";
import { DenominationMatrix, matrixSignature } from "./_DenominationMatrix";

/**
 * The matrix page: filter, load, save.
 *
 * The filter lives in the URL, so a filtered view is bookmarkable and the
 * server does the filtering it will later re-check on save. The component is
 * mounted twice: standalone at /admin/denominations/matrix, and inside
 * /admin/denominations/[id]?tab=matrix with the row filter pinned to that id.
 */

interface ParamsLike {
  get(name: string): string | null;
}

const FIELD_INPUT = "field w-full bg-paper px-3 py-2 text-control text-ink";
const FIELD_LABEL = "meta block";

const MODES: Array<{ value: MatrixFilterMode; label: string }> = [
  { value: "quick", label: "Quick" },
  { value: "standard", label: "Standard" },
  { value: "deep", label: "Deep" },
  { value: "all", label: "All" },
];

function filterFromParams(params: ParamsLike, denomination: string): MatrixFilter {
  const mode = params.get("mode");
  return {
    mode:
      mode === "standard" || mode === "deep" || mode === "all"
        ? mode
        : "quick",
    category: (params.get("category") ?? "").toUpperCase(),
    qtext: params.get("qtext") ?? "",
    active: params.get("active") !== "0",
    family: params.get("family") ?? "",
    name: params.get("q") ?? "",
    denomination: params.get("denomination") ?? denomination,
  };
}

function sameFilter(left: MatrixFilter, right: MatrixFilter): boolean {
  return (
    left.mode === right.mode &&
    left.category === right.category &&
    left.qtext === right.qtext &&
    left.active === right.active &&
    left.family === right.family &&
    left.name === right.name &&
    left.denomination === right.denomination
  );
}

export function DenominationMatrixPage({
  code: fixedCode,
  onLock,
  denomination = "",
  onDirtyChange,
}: {
  code?: string;
  onLock?: () => void;
  denomination?: string;
  /** Reports pending matrix edits, so a host page can guard its own header. */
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
  /** Cells the matrix reports as changed from the loaded data; 0 means clean. */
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
    const params = new URLSearchParams(searchParams.toString());
    params.set("mode", next.mode);
    params.set("active", next.active ? "1" : "0");
    if (next.category !== "") params.set("category", next.category);
    else params.delete("category");
    if (next.qtext !== "") params.set("qtext", next.qtext);
    else params.delete("qtext");
    if (next.family !== "") params.set("family", next.family);
    else params.delete("family");
    if (next.name !== "") params.set("q", next.name);
    else params.delete("q");
    if (next.denomination !== "") params.set("denomination", next.denomination);
    else params.delete("denomination");
    router.replace(pathname + "?" + params.toString(), { scroll: false });
  }

  function updateFilter(patch: Partial<MatrixFilter>) {
    const next = { ...filter, ...patch };
    // Changing the filter reloads the matrix and drops the cells edited against
    // the previous payload, so ask before that discard happens.
    if (dirty && !window.confirm(UNSAVED_CHANGES_MESSAGE)) return;
    setFilter(next);
    pushFilter(next);
  }

  async function save(changes: Parameters<typeof saveDenominationMatrix>[1]) {
    // Do not send changes against a matrix that is still loading or failed to
    // refresh: the rows on screen belong to the previous filter.
    if (code === null || loading || error !== null) return;
    setSaving(true);
    setErrors([]);
    setMessage(null);
    try {
      const result = await saveDenominationMatrix(code, changes, filter);
      setMessage(
        "Saved " + result.updated + (result.updated === 1 ? " cell." : " cells.") +
          (result.warnings.length > 0
            ? " " + result.warnings.length + " unmatched cell(s) were left alone."
            : ""),
      );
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
  // The page keeps the last successful payload on screen while a refresh fails
  // or runs. In both cases it belongs to the previous filter and must not be
  // edited against the filter that is now selected.
  const stale = data !== null && (loading || error !== null);

  const toolbar = (
    <div className="card mt-4 p-4">
      <div className="grid gap-4 md:grid-cols-2">
        <fieldset>
          <legend className="text-control font-semibold text-ink">Rows</legend>
          <div className="mt-2 grid gap-3">
            <label className="flex min-h-[44px] items-center gap-2 text-meta text-ink">
              <input
                type="checkbox"
                checked={filter.active}
                onChange={(event) => updateFilter({ active: event.target.checked })}
                className="h-4 w-4 accent-cerulean-900"
              />
              Active only
            </label>
            <div>
              <label className={FIELD_LABEL} htmlFor="matrix-family">Family</label>
              <select
                id="matrix-family"
                className={FIELD_INPUT}
                value={filter.family}
                onChange={(event) => updateFilter({ family: event.target.value })}
              >
                <option value="">All families</option>
                {families.map((family) => (
                  <option key={family} value={family}>{family}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={FIELD_LABEL} htmlFor="matrix-name">Name contains</label>
              <input
                id="matrix-name"
                className={FIELD_INPUT}
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                onBlur={() => { if (nameDraft !== filter.name) updateFilter({ name: nameDraft.trim() }); }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    updateFilter({ name: nameDraft.trim() });
                  }
                }}
              />
            </div>
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-control font-semibold text-ink">Columns</legend>
          <div className="mt-2 grid gap-3">
            <div>
              <label className={FIELD_LABEL} htmlFor="matrix-mode">Mode</label>
              <select
                id="matrix-mode"
                className={FIELD_INPUT}
                value={filter.mode}
                onChange={(event) => updateFilter({ mode: event.target.value as MatrixFilterMode })}
              >
                {MODES.map((mode) => (
                  <option key={mode.value} value={mode.value}>{mode.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={FIELD_LABEL} htmlFor="matrix-category">Category</label>
              <select
                id="matrix-category"
                className={FIELD_INPUT}
                value={filter.category}
                onChange={(event) => updateFilter({ category: event.target.value })}
              >
                <option value="">All categories</option>
                {categories.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={FIELD_LABEL} htmlFor="matrix-text">Question text contains</label>
              <input
                id="matrix-text"
                className={FIELD_INPUT}
                value={textDraft}
                onChange={(event) => setTextDraft(event.target.value)}
                onBlur={() => { if (textDraft !== filter.qtext) updateFilter({ qtext: textDraft.trim() }); }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    updateFilter({ qtext: textDraft.trim() });
                  }
                }}
              />
            </div>
          </div>
        </fieldset>
      </div>
      {filter.denomination !== "" && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-meta text-ink-muted">
          Pinned to {filter.denomination}
          <button
            type="button"
            className="underline hover:text-ink"
            onClick={() => updateFilter({ denomination: "" })}
          >
            Show all denominations
          </button>
        </p>
      )}
    </div>
  );

  const matrixBody = (
    <>
      {toolbar}
      {message !== null && (
        <p className="mt-3 text-meta leading-snug text-ink-soft" aria-live="polite">{message}</p>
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
