import type { AdminEnv } from "./admin-editor-io";
import { buildSourceDiff, sourceSnapshot, type SourceDiffEntry } from "./admin-source-diff";
import { validateSourceRef } from "../../shared/rules/index.js";
export interface SourceError {
  row: number;
  column: string;
  rule: string;
  message: string;
}
export function collectSourceRefs(
  raw: unknown,
): { sources: Array<Record<string, unknown>>; errors: SourceError[] } | null {
  if (raw === undefined) return { sources: [], errors: [] };
  if (!Array.isArray(raw)) return null;
  const sources: Array<Record<string, unknown>> = [];
  const errors: SourceError[] = [];
  raw.forEach((entry, index) => {
    const source = (entry ?? {}) as Record<string, unknown>;
    const result = validateSourceRef(source, { row: index + 1 });
    errors.push(...(result.errors as SourceError[]));
    if (result.ok) sources.push(source);
  });
  return { sources, errors };
}
export async function loadImportSourceDiff(
  db: AdminEnv["DB"],
  sql: string,
  binds: unknown[],
  sources: Array<Record<string, unknown>>,
): Promise<SourceDiffEntry[]> {
  const stored = await db.prepare(sql).bind(...binds).all();
  return buildSourceDiff(
    (stored.results ?? []).map((row) => sourceSnapshot(row as Record<string, unknown>)),
    sources.map(sourceSnapshot),
  );
}
