"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { AlertTriangle, ExternalLink, Info, Trash2 } from "lucide-react";

import { Button } from "../../../_components/_Button";
import { Dialog } from "../../../_components/_Dialog";
import { forgetModCode } from "../../../../../lib/mod-code";
import { isCodeRefused } from "../../../../../lib/http";
import { sourceDisplay } from "../../../../../lib/source-display";
import { RuleErrors, type RuleFinding } from "../_api";
import {
  createSourceRef,
  deleteSourceRef,
  fetchSourceRefs,
  updateSourceRef,
  SOURCE_STRENGTH_OPTIONS,
  SOURCE_STRENGTH_SHORT,
  type SourceRef,
  type SourceStrength,
  type WrittenSourceStrength,
} from "../../_source-refs";

const FIELD = "field w-full bg-paper px-3 py-2 text-control text-ink";
const FIELD_LABEL = "meta block";

interface SourcesPanelProps {
  code: string;
  tableName: string;
  rowId: string;
  onLock: () => void;
  onCountChange?: (count: number) => void;
  /** Reports a typed but unsubmitted citation so the editor can guard leaving. */
  onDirtyChange?: (dirty: boolean) => void;
  /** When present, the field is a select and refs are grouped under these labels. */
  fields?: Array<{ value: string; label: string }>;
  /** Field pre-selected in that select. */
  defaultField?: string;
}

function messageOf(caught: unknown): string {
  return caught instanceof Error ? caught.message : "The request failed.";
}

/**
 * This panel lives inside the record's form. Enter in a text input should not
 * submit the whole record.
 */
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

/**
 * The provenance editor for one record. It owns its own read and write calls so
 * mounting it never participates in the surrounding record's save: a citation
 * is committed the moment it is added, independent of a question or
 * denomination still being edited.
 */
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

  const [refs, setRefs] = useState<SourceRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [citation, setCitation] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [retrievedAt, setRetrievedAt] = useState("");
  const [inferred, setInferred] = useState(false);
  const [strength, setStrength] = useState<WrittenSourceStrength>("secondary");
  const [updatingStrengthId, setUpdatingStrengthId] = useState<number | null>(null);
  const [fieldName, setFieldName] = useState(defaultField ?? "");
  const [findings, setFindings] = useState<RuleFinding[]>([]);
  const [warnings, setWarnings] = useState<RuleFinding[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<SourceRef | null>(null);

  const draftDirty =
    adding &&
    (citation.trim() !== "" ||
      description.trim() !== "" ||
      url.trim() !== "" ||
      retrievedAt !== "" ||
      inferred ||
      (fields !== undefined && fieldName !== (defaultField ?? "")));

  useEffect(() => {
    onDirtyChangeRef.current?.(draftDirty);
  }, [draftDirty]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetchSourceRefs(code, tableName, rowId)
      .then((rows) => {
        if (cancelled) {
          return;
        }
        setRefs(rows);
        onCountChangeRef.current?.(rows.length);
      })
      .catch((caught: unknown) => {
        if (cancelled) {
          return;
        }
        const message = messageOf(caught);
        if (isCodeRefused(caught)) {
          forgetModCode();
          onLockRef.current();
          return;
        }
        setLoadError(message);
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
    setRefs(rows);
    onCountChangeRef.current?.(rows.length);
  }

  async function add(): Promise<void> {
    setFindings([]);
    setWarnings([]);
    setError(null);
    setNotice(null);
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
      setCitation("");
      setDescription("");
      setUrl("");
      setRetrievedAt("");
      setInferred(false);
      setStrength("secondary");
      setFieldName(defaultField ?? "");
      await refresh();
      setAdding(false);
      setNotice("Source added.");
    } catch (caught: unknown) {
      if (caught instanceof RuleErrors) {
        setFindings(caught.errors);
        setWarnings(caught.warnings);
      } else {
        const message = messageOf(caught);
        if (isCodeRefused(caught)) {
          forgetModCode();
          onLockRef.current();
          return;
        }
        setError(message);
      }
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: number): Promise<void> {
    setFindings([]);
    setWarnings([]);
    setError(null);
    setNotice(null);
    setDeletingId(id);
    try {
      await deleteSourceRef(code, id);
      await refresh();
      setNotice("Source removed.");
    } catch (caught: unknown) {
      if (caught instanceof RuleErrors) {
        setFindings(caught.errors);
        setWarnings(caught.warnings);
      } else {
        const message = messageOf(caught);
        if (isCodeRefused(caught)) {
          forgetModCode();
          onLockRef.current();
          return;
        }
        setError(message);
      }
    } finally {
      setDeletingId(null);
      setPendingDelete(null);
    }
  }

  async function changeStrength(id: number, value: WrittenSourceStrength): Promise<void> {
    setFindings([]);
    setWarnings([]);
    setError(null);
    setNotice(null);
    setUpdatingStrengthId(id);
    try {
      await updateSourceRef(code, id, { source_strength: value });
      await refresh();
      setNotice("Source strength updated.");
    } catch (caught: unknown) {
      if (caught instanceof RuleErrors) {
        setFindings(caught.errors);
        setWarnings(caught.warnings);
      } else {
        const message = messageOf(caught);
        if (isCodeRefused(caught)) {
          forgetModCode();
          onLockRef.current();
          return;
        }
        setError(message);
      }
    } finally {
      setUpdatingStrengthId(null);
    }
  }

  function strengthBadge(ref: SourceRef) {
    const value: SourceStrength =
      ref.source_strength ?? (ref.is_inferred === 1 ? "inferred" : "secondary");
    return (
      <span
        className="meta rounded-card border border-rule px-1.5 py-0.5 text-ink-muted"
        data-testid={`admin-source-strength-badge-${ref.id}`}
        title={
          ref.is_inferred === 1
            ? "Inferred basis — no written source; certainty is capped at Leaning"
            : `Evidence strength: ${SOURCE_STRENGTH_SHORT[value] ?? value}`
        }
      >
        {SOURCE_STRENGTH_SHORT[value] ?? value}
      </span>
    );
  }

  function strengthSelect(ref: SourceRef) {
    if (ref.is_inferred === 1) return null;
    const value: WrittenSourceStrength =
      ref.source_strength === "primary" ||
      ref.source_strength === "strong_secondary" ||
      ref.source_strength === "contested"
        ? ref.source_strength
        : "secondary";
    return (
      <select
        aria-label={`Evidence strength for ${ref.citation_text}`}
        className="field bg-paper px-2 py-0.5 text-micro text-ink"
        value={value}
        disabled={updatingStrengthId !== null || deletingId !== null}
        data-testid={`admin-source-strength-${ref.id}`}
        onChange={(event) =>
          void changeStrength(ref.id, event.target.value as WrittenSourceStrength)
        }
      >
        {SOURCE_STRENGTH_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <div className="well p-3" onKeyDown={preventEnterSubmit}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="meta">Sources</h3>
        <span className="num text-micro text-ink-muted">{refs.length}</span>
      </div>

      {loading ? (
        <p className="mt-2 text-meta text-ink-muted">Loading sources…</p>
      ) : null}
      {loadError !== null ? (
        <p role="alert" className="mt-2 text-meta leading-snug font-medium text-punch-ink">
          {loadError}
        </p>
      ) : null}
      {!loading && loadError === null && refs.length === 0 ? (
        <p className="mt-2 text-meta text-ink-muted">No sources cited yet.</p>
      ) : null}

      {refs.length > 0 && fields === undefined ? (
        <ul className="mt-2 space-y-2">
          {refs.map((ref) => {
            const display = sourceDisplay(ref);
            return (
              <li
                key={ref.id}
                className="flex items-start justify-between gap-3 border-b border-rule pb-2 last:border-b-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-control leading-snug text-ink">
                    <span>{display.primary}</span>
                    {strengthBadge(ref)}
                    {strengthSelect(ref)}
                  </p>
                  {display.secondary !== null ? (
                    <p className="mt-1 text-meta leading-snug text-ink-soft">{display.secondary}</p>
                  ) : null}
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-micro text-ink-muted">
                    {ref.field_name !== null ? <span className="num">{ref.field_name}</span> : null}
                    {ref.retrieved_at !== null ? (
                      <time className="num" dateTime={ref.retrieved_at}>
                        {ref.retrieved_at}
                      </time>
                    ) : null}
                    {ref.url !== null ? (
                      <a
                        href={ref.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-accent-deep hover:underline"
                      >
                        <ExternalLink aria-hidden="true" className="h-3 w-3" />
                        Open
                      </a>
                    ) : null}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  tone="danger"
                  size="sm"
                  icon={Trash2}
                  onClick={() => setPendingDelete(ref)}
                  disabled={deletingId === ref.id}
                  aria-label={`Delete source ${ref.citation_text}`}
                >
                  Delete
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {refs.length > 0 && fields !== undefined ? (
        <div className="mt-2 space-y-3">
          {[...fields, { value: "", label: "General" }].map((group) => {
            const groupRefs = refs.filter((ref) =>
              group.value === ""
                ? ref.field_name === null || ref.field_name === ""
                : ref.field_name === group.value,
            );
            if (groupRefs.length === 0) return null;
            return (
              <div key={group.value === "" ? "general" : group.value}>
                <p className="meta">{group.label}</p>
                <ul className="mt-1 space-y-2">
                  {groupRefs.map((ref) => {
                    const display = sourceDisplay(ref);
                    return (
                      <li
                        key={ref.id}
                        className="flex items-start justify-between gap-3 border-b border-rule pb-2 last:border-b-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 text-control leading-snug text-ink">
                            <span>{display.primary}</span>
                            {strengthBadge(ref)}
                            {strengthSelect(ref)}
                          </p>
                          {display.secondary !== null ? (
                            <p className="mt-1 text-meta leading-snug text-ink-soft">{display.secondary}</p>
                          ) : null}
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-micro text-ink-muted">
                            {ref.retrieved_at !== null ? (
                              <time className="num" dateTime={ref.retrieved_at}>
                                {ref.retrieved_at}
                              </time>
                            ) : null}
                            {ref.url !== null ? (
                              <a
                                href={ref.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-accent-deep hover:underline"
                              >
                                <ExternalLink aria-hidden="true" className="h-3 w-3" />
                                Open
                              </a>
                            ) : null}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          tone="danger"
                          size="sm"
                          icon={Trash2}
                          onClick={() => setPendingDelete(ref)}
                          disabled={deletingId === ref.id}
                          data-testid={"admin-source-delete-" + ref.id}
                          aria-label={`Delete source ${ref.citation_text}`}
                        >
                          Delete
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      ) : null}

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
        {adding && (
          <>
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          <div className="md:col-span-2">
            <label className={FIELD_LABEL} htmlFor={`${uid}-citation`}>
              Citation text
            </label>
            <textarea
              id={`${uid}-citation`}
              rows={2}
              className={`${FIELD} leading-relaxed`}
              data-testid="admin-source-citation"
              value={citation}
              aria-required="true"
              onChange={(event) => setCitation(event.target.value)}
            />
          </div>
          <div className="md:col-span-2">
            <label className={FIELD_LABEL} htmlFor={`${uid}-description`}>
              Description (15–25 words)
            </label>
            <textarea
              id={`${uid}-description`}
              rows={2}
              className={`${FIELD} leading-relaxed`}
              data-testid="admin-source-description"
              value={description}
              aria-describedby={`${uid}-description-hint`}
              onChange={(event) => setDescription(event.target.value)}
            />
            <p id={`${uid}-description-hint`} className="mt-1 text-micro text-ink-muted">
              What this source says about this answer, or why this stance is inferred.
            </p>
          </div>
          <div className="md:col-span-2">
            <label className="flex items-start gap-2 text-control leading-snug text-ink">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4"
                checked={inferred}
                data-testid="admin-source-inferred"
                onChange={(event) => {
                  setInferred(event.target.checked);
                  setStrength("secondary");
                  if (event.target.checked) setUrl("");
                }}
              />
              <span>
                Inferred — no written source
                <span className="block text-meta text-ink-muted">
                  The citation text states the basis; the URL stays empty.
                </span>
              </span>
            </label>
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor={`${uid}-strength`}>
              Evidence strength
            </label>
            <select
              id={`${uid}-strength`}
              className={FIELD}
              data-testid="admin-source-strength"
              value={inferred ? "inferred" : strength}
              disabled={inferred}
              aria-describedby={`${uid}-strength-hint`}
              onChange={(event) => setStrength(event.target.value as WrittenSourceStrength)}
            >
              {inferred ? (
                <option value="inferred">Inferred — no written source</option>
              ) : (
                SOURCE_STRENGTH_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))
              )}
            </select>
            <p id={`${uid}-strength-hint`} className="mt-1 text-micro text-ink-muted">
              {inferred
                ? "An inferred basis caps certainty at Leaning."
                : "Stronger evidence allows higher certainty (§3.3)."}
            </p>
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor={`${uid}-url`}>
              URL
            </label>
            <input
              id={`${uid}-url`}
              type="url"
              inputMode="url"
              placeholder={inferred ? "Not used for an inferred basis" : "https://"}
              className={FIELD}
              value={inferred ? "" : url}
              disabled={inferred}
              onChange={(event) => setUrl(event.target.value)}
            />
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor={`${uid}-retrieved`}>
              Retrieved
            </label>
            <input
              id={`${uid}-retrieved`}
              type="date"
              className={FIELD}
              value={retrievedAt}
              onChange={(event) => setRetrievedAt(event.target.value)}
            />
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor={`${uid}-field`}>
              Field{fields === undefined ? " (optional)" : ""}
            </label>
            {fields === undefined ? (
              <input
                id={`${uid}-field`}
                type="text"
                placeholder="e.g. full_text"
                className={FIELD}
                value={fieldName}
                onChange={(event) => setFieldName(event.target.value)}
              />
            ) : (
              <select
                id={`${uid}-field`}
                className={FIELD}
                value={fieldName}
                onChange={(event) => setFieldName(event.target.value)}
              >
                <option value="">General</option>
                {fields.map((field) => (
                  <option key={field.value} value={field.value}>
                    {field.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="mt-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void add()}
            disabled={saving}
            data-testid="admin-source-submit"
          >
            {saving ? "Adding" : "Add source"}
          </Button>
        </div>
          </>
        )}
        <div aria-live="polite">
          {findings.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {findings.map((finding, index) => (
                <li
                  key={`error-${finding.row}-${finding.column}-${finding.rule}-${index}`}
                  data-severity="error"
                  className="flex items-start gap-2 text-meta leading-snug text-punch-ink"
                >
                  <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    <span className="font-medium">{finding.column}:</span> {finding.message}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {warnings.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {warnings.map((warning, index) => (
                <li
                  key={`warning-${warning.row}-${warning.column}-${warning.rule}-${index}`}
                  data-severity="warning"
                  className="flex items-start gap-2 text-meta leading-snug text-ink-muted"
                >
                  <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{warning.message}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {error !== null ? (
            <p role="alert" className="mt-2 text-meta leading-snug font-medium text-punch-ink">
              {error}
            </p>
          ) : null}
          {notice !== null ? <p className="mt-2 text-meta text-ink-muted">{notice}</p> : null}
        </div>
      </div>

      {pendingDelete !== null && (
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
      )}
    </div>
  );
}
