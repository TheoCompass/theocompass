export interface AdminEnv {
  DB: D1Database;
  ADMIN_CODE?: string;
}
export function json(body: unknown, status: number, headers: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "content-type": "application/json; charset=utf-8" },
  });
}
export function textOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === "" ? null : text;
}
export function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
export async function readJsonObject(
  request: Request,
  headers: HeadersInit,
): Promise<Record<string, unknown> | Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "The request body must be JSON." }, 400, headers);
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "The request body must be a JSON object." }, 400, headers);
  }
  return body as Record<string, unknown>;
}
export function parseLimit(raw: string | null, fallback: number): number {
  const requested = Number(raw ?? fallback);
  return Number.isFinite(requested) && requested > 0
    ? Math.min(Math.floor(requested), fallback)
    : fallback;
}
export function parseOffset(raw: string | null): number {
  const requested = Number(raw ?? 0);
  return Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : 0;
}
export function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}
export function placeholders(count: number, width: number): string {
  return Array.from({ length: count }, () =>
    `(${Array.from({ length: width }, () => "?").join(", ")})`,
  ).join(", ");
}
export function sourceRefInsert(
  db: D1Database,
  source: Record<string, unknown>,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO source_refs
         (table_name, row_id, field_name, citation_text, url, retrieved_at, is_inferred)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      String(source.table_name),
      String(source.row_id),
      source.field_name === null || source.field_name === undefined ? null : String(source.field_name),
      String(source.citation_text),
      source.url === null || source.url === undefined ? null : String(source.url),
      source.retrieved_at === null || source.retrieved_at === undefined
        ? null
        : String(source.retrieved_at),
      source.is_inferred === true || source.is_inferred === 1 || source.is_inferred === "1" ? 1 : 0,
    );
}
