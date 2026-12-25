"use client";
import { AlertTriangle, ExternalLink, Info, Trash2 } from "lucide-react";
import { Button } from "../../../_components/_Button";
import { sourceDisplay } from "../../../../../lib/source-display";
import type { RuleFinding } from "../_api";
import {
  SOURCE_STRENGTH_OPTIONS,
  SOURCE_STRENGTH_SHORT,
  type SourceRef,
  type SourceStrength,
  type WrittenSourceStrength,
} from "../../_source-refs";
export const FIELD = "field w-full bg-paper px-3 py-2 text-control text-ink";
export const FIELD_LABEL = "meta block";
export function SourceMessages({
  findings,
  warnings,
  error,
  notice,
}: {
  findings: RuleFinding[];
  warnings: RuleFinding[];
  error: string | null;
  notice: string | null;
}) {
  return (
    <>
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
    </>
  );
}
export function writtenStrength(ref: SourceRef): WrittenSourceStrength {
  return ref.source_strength === "primary" ||
    ref.source_strength === "strong_secondary" ||
    ref.source_strength === "contested"
    ? ref.source_strength
    : "secondary";
}
function SourceRow({
  source,
  grouped,
  deletingId,
  updatingStrengthId,
  onRequestDelete,
  onChangeStrength,
}: {
  source: SourceRef;
  grouped: boolean;
  deletingId: number | null;
  updatingStrengthId: number | null;
  onRequestDelete: (source: SourceRef) => void;
  onChangeStrength: (id: number, value: WrittenSourceStrength) => void;
}) {
  const display = sourceDisplay(source);
  const strength: SourceStrength =
    source.source_strength ?? (source.is_inferred === 1 ? "inferred" : "secondary");
  return (
    <li className="flex items-start justify-between gap-3 border-b border-rule pb-2 last:border-b-0 last:pb-0">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-control leading-snug text-ink">
          <span>{display.primary}</span>
          <span
            className={`meta rounded-card border px-1.5 py-0.5 text-ink-muted ${
              source.is_inferred === 1 ? "border-dashed border-rule" : "border-rule"
            }`}
            data-testid={`admin-source-strength-badge-${source.id}`}
            title={
              source.is_inferred === 1
                ? "Evidence basis: Inferred basis — no written source; says how we know this, not how important the belief is"
                : `Evidence basis: ${SOURCE_STRENGTH_SHORT[strength] ?? strength} — how we know this, not how important the belief is`
            }
          >
            {SOURCE_STRENGTH_SHORT[strength] ?? strength}
          </span>
          {source.is_inferred === 1 ? null : (
            <select
              aria-label={`Evidence basis for ${source.citation_text}`}
              className="field bg-paper px-2 py-0.5 text-micro text-ink"
              value={writtenStrength(source)}
              disabled={updatingStrengthId !== null || deletingId !== null}
              data-testid={`admin-source-strength-${source.id}`}
              onChange={(event) =>
                onChangeStrength(source.id, event.target.value as WrittenSourceStrength)
              }
            >
              {SOURCE_STRENGTH_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
        </p>
        {display.secondary !== null ? (
          <p className="mt-1 text-meta leading-snug text-ink-soft">{display.secondary}</p>
        ) : null}
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-micro text-ink-muted">
          {!grouped && source.field_name !== null ? (
            <span className="num">{source.field_name}</span>
          ) : null}
          {source.retrieved_at !== null ? (
            <time className="num" dateTime={source.retrieved_at}>
              {source.retrieved_at}
            </time>
          ) : null}
          {source.url !== null ? (
            <a
              href={source.url}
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
        onClick={() => onRequestDelete(source)}
        disabled={deletingId === source.id}
        data-testid={grouped ? "admin-source-delete-" + source.id : undefined}
        aria-label={`Delete source ${source.citation_text}`}
      >
        Delete
      </Button>
    </li>
  );
}
export function SourceList({
  sources,
  fields,
  deletingId,
  updatingStrengthId,
  onRequestDelete,
  onChangeStrength,
}: {
  sources: SourceRef[];
  fields: Array<{ value: string; label: string }> | undefined;
  deletingId: number | null;
  updatingStrengthId: number | null;
  onRequestDelete: (source: SourceRef) => void;
  onChangeStrength: (id: number, value: WrittenSourceStrength) => void;
}) {
  if (sources.length === 0) return null;
  const row = (source: SourceRef, grouped: boolean) => (
    <SourceRow
      key={source.id}
      source={source}
      grouped={grouped}
      deletingId={deletingId}
      updatingStrengthId={updatingStrengthId}
      onRequestDelete={onRequestDelete}
      onChangeStrength={onChangeStrength}
    />
  );
  if (fields === undefined) {
    return <ul className="mt-2 space-y-2">{sources.map((source) => row(source, false))}</ul>;
  }
  return (
    <div className="mt-2 space-y-3">
      {[...fields, { value: "", label: "General" }].map((group) => {
        const groupRefs = sources.filter((source) =>
          group.value === ""
            ? source.field_name === null || source.field_name === ""
            : source.field_name === group.value,
        );
        if (groupRefs.length === 0) return null;
        return (
          <div key={group.value === "" ? "general" : group.value}>
            <p className="meta">{group.label}</p>
            <ul className="mt-1 space-y-2">{groupRefs.map((source) => row(source, true))}</ul>
          </div>
        );
      })}
    </div>
  );
}
