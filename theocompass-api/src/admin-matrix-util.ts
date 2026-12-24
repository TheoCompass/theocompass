export function cellKey(denominationId: string, questionId: string): string {
  return `${denominationId}\u0000${questionId}`;
}
export function trimmed(value: unknown): string {
  return String(value ?? "").trim();
}
export function matrixJson(body: unknown, status: number, headers: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...(headers as Record<string, string>), "content-type": "application/json" },
  });
}
