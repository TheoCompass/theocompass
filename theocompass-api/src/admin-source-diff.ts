// Preview-only provenance diff for the admin import endpoints.
//
// A record import can replace every citation attached to the record, but the
// record diff alone cannot show that. This module compares the stored refs with
// the submitted set so a dry run can be reviewed before anything is written.
// It is deliberately read-only: callers append the result to a dry-run payload,
// and the apply path keeps its existing single-batch behavior.

export interface SourceSnapshot {
  table_name: string;
  row_id: string;
  field_name: string | null;
  citation_text: string;
  url: string | null;
  retrieved_at: string | null;
  is_inferred: number;
}

export interface SourceDiffEntry {
  action: "added" | "removed" | "changed";
  table_name: string;
  row_id: string;
  field_name: string | null;
  before: SourceSnapshot | null;
  after: SourceSnapshot | null;
}

function textOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === "" ? null : text;
}

export function sourceSnapshot(row: Record<string, unknown>): SourceSnapshot {
  return {
    table_name: String(row.table_name ?? ""),
    row_id: String(row.row_id ?? ""),
    field_name: textOrNull(row.field_name),
    citation_text: String(row.citation_text ?? ""),
    url: textOrNull(row.url),
    retrieved_at: textOrNull(row.retrieved_at),
    is_inferred: row.is_inferred === true || row.is_inferred === 1 || row.is_inferred === "1" ? 1 : 0,
  };
}

function identity(source: SourceSnapshot): string {
  return [
    source.table_name,
    source.row_id,
    source.field_name ?? "",
    source.citation_text,
    source.url ?? "",
    source.retrieved_at ?? "",
    String(source.is_inferred ?? 0),
  ].join("\u0000");
}

function slot(source: SourceSnapshot): string {
  return [source.table_name, source.row_id, source.field_name ?? ""].join("\u0000");
}

function groupBySlot(sources: readonly SourceSnapshot[]): Map<string, SourceSnapshot[]> {
  const groups = new Map<string, SourceSnapshot[]>();
  for (const source of sources) {
    const list = groups.get(slot(source)) ?? [];
    list.push(source);
    groups.set(slot(source), list);
  }
  return groups;
}

/**
 * Compare two citation sets. An entry that keeps table, row and field but
 * changes text, URL or date is reported as one "changed" item rather than an
 * unrelated removal plus addition.
 */
export function buildSourceDiff(
  before: readonly SourceSnapshot[],
  after: readonly SourceSnapshot[],
): SourceDiffEntry[] {
  const beforeByIdentity = new Map<string, SourceSnapshot>();
  for (const source of before) beforeByIdentity.set(identity(source), source);
  const afterByIdentity = new Map<string, SourceSnapshot>();
  for (const source of after) afterByIdentity.set(identity(source), source);

  const removed: SourceSnapshot[] = [];
  for (const [key, source] of beforeByIdentity) {
    if (!afterByIdentity.has(key)) removed.push(source);
  }
  const added: SourceSnapshot[] = [];
  for (const [key, source] of afterByIdentity) {
    if (!beforeByIdentity.has(key)) added.push(source);
  }

  const removedBySlot = groupBySlot(removed);
  const addedBySlot = groupBySlot(added);
  const result: SourceDiffEntry[] = [];

  for (const [key, oldSources] of removedBySlot) {
    const newSources = addedBySlot.get(key) ?? [];
    const paired = Math.min(oldSources.length, newSources.length);
    for (let index = 0; index < paired; index += 1) {
      const oldSource = oldSources[index];
      const newSource = newSources[index];
      result.push({
        action: "changed",
        table_name: newSource.table_name,
        row_id: newSource.row_id,
        field_name: newSource.field_name,
        before: oldSource,
        after: newSource,
      });
    }
    for (let index = paired; index < oldSources.length; index += 1) {
      const source = oldSources[index];
      result.push({
        action: "removed",
        table_name: source.table_name,
        row_id: source.row_id,
        field_name: source.field_name,
        before: source,
        after: null,
      });
    }
    for (let index = paired; index < newSources.length; index += 1) {
      const source = newSources[index];
      result.push({
        action: "added",
        table_name: source.table_name,
        row_id: source.row_id,
        field_name: source.field_name,
        before: null,
        after: source,
      });
    }
  }

  for (const [key, newSources] of addedBySlot) {
    if (removedBySlot.has(key)) continue;
    for (const source of newSources) {
      result.push({
        action: "added",
        table_name: source.table_name,
        row_id: source.row_id,
        field_name: source.field_name,
        before: null,
        after: source,
      });
    }
  }

  return result.sort((left, right) => {
    const row = left.row_id.localeCompare(right.row_id);
    if (row !== 0) return row;
    const field = (left.field_name ?? "").localeCompare(right.field_name ?? "");
    if (field !== 0) return field;
    return left.action.localeCompare(right.action);
  });
}
