export interface DataVersionEnv {
  DB: D1Database;
}
let cachedDataVersion: string | null = null;
export async function getDataVersion(env: DataVersionEnv): Promise<string> {
  if (cachedDataVersion) return cachedDataVersion;
  try {
    const row = await env.DB.prepare(
      "SELECT value FROM app_meta WHERE key = 'dataset_version'"
    ).first<{ value: string | null }>();
    cachedDataVersion = row && row.value ? String(row.value) : "unknown";
  } catch {
    cachedDataVersion = "unknown";
  }
  return cachedDataVersion;
}
