import { request } from "./http.ts";
import { isRecord } from "./guards.ts";
import { sendJson, shapeError } from "./api-shape.ts";
export type FoundingMemberSource = "home" | "results";
export interface FoundingMemberSignup {
  email: string;
  source: FoundingMemberSource;
  locale?: string;
  website?: string;
}
export async function joinFoundingMembers(signup: FoundingMemberSignup): Promise<boolean> {
  try {
    const body = await sendJson<{ ok?: unknown }>("POST", "/api/founding-members", signup, {
      fallback: "Failed to join the founding members",
    });
    return body?.ok === true;
  } catch {
    return false;
  }
}
export interface FoundingMemberRow {
  id: number;
  email: string;
  source: string;
  locale: string | null;
  createdAt: string;
}
export interface FoundingMembersList {
  total: number;
  members: FoundingMemberRow[];
}
function isFoundingMemberRow(value: unknown): value is FoundingMemberRow {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "number" &&
    typeof value.email === "string" &&
    typeof value.source === "string" &&
    (typeof value.locale === "string" || value.locale === null) &&
    typeof value.createdAt === "string"
  );
}
export async function fetchFoundingMembers(code: string): Promise<FoundingMembersList> {
  const body = await request<{ ok?: unknown; total?: unknown; members?: unknown }>(
    "/api/founding-members",
    {},
    { adminCode: code, fallback: "Could not load the founding-member list" }
  );
  const members: unknown = body?.members;
  if (body?.ok !== true || !Array.isArray(members) || !members.every(isFoundingMemberRow)) {
    throw shapeError("The founding-member list came back empty", body);
  }
  return { total: typeof body.total === "number" ? body.total : members.length, members };
}
function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
export function foundingMembersCsv(members: FoundingMemberRow[]): string {
  const lines = ["email,source,locale,created_at"];
  for (const row of members) {
    lines.push([row.email, row.source, row.locale ?? "", row.createdAt].map(csvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}
