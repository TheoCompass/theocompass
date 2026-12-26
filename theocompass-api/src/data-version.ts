export interface DataVersionEnv {
  DB: D1Database;
}
export async function getDataVersion(env: DataVersionEnv): Promise<string> {
  try {
    const row = await env.DB.prepare(
      "SELECT value FROM app_meta WHERE key = 'dataset_version'"
    ).first<{ value: string | null }>();
    return row && row.value ? String(row.value) : "unknown";
  } catch {
    return "unknown";
  }
}
