"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "../../../_components/_Button";
import { Dialog } from "../../../_components/_Dialog";
import { forgetModCode } from "../../../../../lib/mod-code";
import { isCodeRefused } from "../../../../../lib/http";
import { RuleErrors, type RuleFinding } from "../_api";
import {
  createSourceRef,
  deleteSourceRef,
  fetchSourceRefs,
  updateSourceRef,
  type SourceRef,
  type WrittenSourceStrength,
} from "../../_source-refs";
import { useCitationDraft } from "./sources-panel-draft";
import { AddCitationForm } from "./sources-panel-form";
import { SourceList, SourceMessages } from "./sources-panel-shared";
interface SourcesPanelProps {
  code: string;
  tableName: string;
  rowId: string;
  onLock: () => void;
  onCountChange?: (count: number) => void;
  onDirtyChange?: (dirty: boolean) => void;
  fields?: Array<{ value: string; label: string }>;
  defaultField?: string;
}
function messageOf(caught: unknown): string {
  return caught instanceof Error ? caught.message : "The request failed.";
}
function preventEnterSubmit(event: KeyboardEvent<HTMLDivElement>): void {
  const target = event.target;
  if (
    event.key === "Enter" &&
    target instanceof HTMLElement &&
    (target.tagName === "INPUT" || target.tagName === "SELECT")
  ) {
    event.preventDefault();
  }
}
export function SourcesPanel({
  code,
  tableName,
  rowId,
  onLock,
  onCountChange,
  onDirtyChange,
  fields,
  defaultField,
}: SourcesPanelProps) {
  const uid = useId();
  const onLockRef = useRef(onLock);
  const onCountChangeRef = useRef(onCountChange);
  const onDirtyChangeRef = useRef(onDirtyChange);
  useEffect(() => {
    onLockRef.current = onLock;
  }, [onLock]);
  useEffect(() => {
    onCountChangeRef.current = onCountChange;
  }, [onCountChange]);
  useEffect(() => {
    onDirtyChangeRef.current = onDirtyChange;
  }, [onDirtyChange]);
  const [sources, setSources] = useState<SourceRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [updatingStrengthId, setUpdatingStrengthId] = useState<number | null>(null);
  const [findings, setFindings] = useState<RuleFinding[]>([]);
  const [warnings, setWarnings] = useState<RuleFinding[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SourceRef | null>(null);
  const draft = useCitationDraft(fields, defaultField);
  const {
    adding,
    setAdding,
    citation,
    description,
    url,
    retrievedAt,
    inferred,
    strength,
    fieldName,
  } = draft;
  useEffect(() => {
    onDirtyChangeRef.current?.(draft.dirty);
  }, [draft.dirty]);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetchSourceRefs(code, tableName, rowId)
      .then((rows) => {
        if (cancelled) {
          return;
        }
        setSources(rows);
        onCountChangeRef.current?.(rows.length);
      })
      .catch((caught: unknown) => {
        if (cancelled) {
          return;
        }
        if (isCodeRefused(caught)) {
          forgetModCode();
          onLockRef.current();
          return;
        }
        setLoadError(messageOf(caught));
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [code, rowId, tableName]);
  async function refresh(): Promise<void> {
    const rows = await fetchSourceRefs(code, tableName, rowId);
    setSources(rows);
    onCountChangeRef.current?.(rows.length);
  }
  function clearMessages(): void {
    setFindings([]);
    setWarnings([]);
    setError(null);
    setNotice(null);
  }
  function fail(caught: unknown): void {
    if (caught instanceof RuleErrors) {
      setFindings(caught.errors);
      setWarnings(caught.warnings);
    } else if (isCodeRefused(caught)) {
      forgetModCode();
      onLockRef.current();
    } else {
      setError(messageOf(caught));
    }
  }
  async function add(): Promise<void> {
    clearMessages();
    if (citation.trim() === "") {
      setFindings([
        {
          row: 1,
          column: "citation_text",
          rule: "required",
          message: "Citation text is required.",
        },
      ]);
      return;
    }
    setSaving(true);
    try {
      await createSourceRef(code, {
        table_name: tableName,
        row_id: rowId,
        field_name: fieldName.trim() === "" ? null : fieldName.trim(),
        citation_text: citation.trim(),
        description: description.trim(),
        url: inferred || url.trim() === "" ? null : url.trim(),
        retrieved_at: retrievedAt === "" ? null : retrievedAt,
        is_inferred: inferred ? 1 : 0,
        source_strength: inferred ? "inferred" : strength,
      });
      draft.reset();
      await refresh();
      setAdding(false);
      setNotice("Source added.");
    } catch (caught: unknown) {
      fail(caught);
    } finally {
      setSaving(false);
    }
  }
  async function remove(id: number): Promise<void> {
    clearMessages();
    setDeletingId(id);
    try {
      await deleteSourceRef(code, id);
      await refresh();
      setNotice("Source removed.");
    } catch (caught: unknown) {
      fail(caught);
    } finally {
      setDeletingId(null);
      setPendingDelete(null);
    }
  }
  async function changeStrength(id: number, value: WrittenSourceStrength): Promise<void> {
    clearMessages();
    setUpdatingStrengthId(id);
    try {
      await updateSourceRef(code, id, { source_strength: value });
      await refresh();
      setNotice("Evidence basis updated.");
    } catch (caught: unknown) {
      fail(caught);
    } finally {
      setUpdatingStrengthId(null);
    }
  }
  return (
    <div className="well p-3" onKeyDown={preventEnterSubmit}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="meta">Sources</h3>
        <span className="num text-micro text-ink-muted">{sources.length}</span>
      </div>
      <p className="mt-1 text-micro text-ink-muted">
        Evidence basis says how we know this, not how important the belief is.
      </p>

      {loading ? <p className="mt-2 text-meta text-ink-muted">Loading sources…</p> : null}
      {loadError !== null ? (
        <p role="alert" className="mt-2 text-meta leading-snug font-medium text-punch-ink">
          {loadError}
        </p>
      ) : null}
      {!loading && loadError === null && sources.length === 0 ? (
        <p className="mt-2 text-meta text-ink-muted">No sources cited yet.</p>
      ) : null}

      <SourceList
        sources={sources}
        fields={fields}
        deletingId={deletingId}
        updatingStrengthId={updatingStrengthId}
        onRequestDelete={(source) => setPendingDelete(source)}
        onChangeStrength={(id, value) => void changeStrength(id, value)}
      />

      <div className="mt-3 border-t border-rule pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="meta">Add a citation</p>
          {adding ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setAdding(false)}
              data-testid="admin-source-cancel"
            >
              Cancel
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setAdding(true)}
              data-testid="admin-source-add"
            >
              Add source
            </Button>
          )}
        </div>
        {adding ? (
          <AddCitationForm
            uid={uid}
            draft={draft}
            saving={saving}
            fields={fields}
            onSubmit={add}
          />
        ) : null}
        <div aria-live="polite">
          <SourceMessages findings={findings} warnings={warnings} error={error} notice={notice} />
        </div>
      </div>

      {pendingDelete !== null ? (
        <Dialog
          open
          onClose={() => {
            if (deletingId === null) setPendingDelete(null);
          }}
          eyebrow="Sources"
          title="Delete this source?"
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPendingDelete(null)}
                disabled={deletingId !== null}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                tone="danger"
                loading={deletingId === pendingDelete.id}
                onClick={() => void remove(pendingDelete.id)}
              >
                Delete
              </Button>
            </>
          }
        >
          <p>This removes the citation from this record. It cannot be undone.</p>
          <p className="mt-2 text-control font-medium text-ink">{pendingDelete.citation_text}</p>
        </Dialog>
      ) : null}
    </div>
  );
}
