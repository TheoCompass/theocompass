export const DEFAULT_BASE_URL = 'http://127.0.0.1:8787';
export const DEV_ADMIN_CODE = 'mod';
export function isLocalBaseUrl(baseUrl) {
  try {
    const host = new URL(baseUrl).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  } catch {
    return false;
  }
}
export function resolveAdminConfig(config, env = process.env) {
  const configured =
    config && typeof config === 'object' && typeof /** @type {{baseUrl?: unknown}} */ (config).baseUrl === 'string'
      ? /** @type {{baseUrl: string}} */ (config).baseUrl
      : '';
  const fromEnv = typeof env.THEOCOMPASS_API_BASE === 'string' ? env.THEOCOMPASS_API_BASE : '';
  const baseUrl = (configured.trim() || fromEnv.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const fromEnvCode = typeof env.THEOCOMPASS_ADMIN_CODE === 'string' ? env.THEOCOMPASS_ADMIN_CODE.trim() : '';
  const adminCode = fromEnvCode !== '' ? fromEnvCode : isLocalBaseUrl(baseUrl) ? DEV_ADMIN_CODE : '';
  return { baseUrl, hasAdminCode: adminCode !== '', adminCode };
}
export function createAdminClient({ baseUrl, adminCode, fetchImpl = globalThis.fetch }) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('No fetch implementation is available in this runtime.');
  }
  async function request(method, path, body) {
    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          'X-Admin-Code': adminCode,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (error) {
      return {
        ok: false,
        status: 0,
        body: null,
        error: `could not reach the admin API at ${baseUrl}: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
    let parsed = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
    if (response.ok && parsed !== null && typeof parsed === 'object' && parsed.ok === true) {
      return { ok: true, status: response.status, body: parsed };
    }
    const message =
      parsed && typeof parsed === 'object' && typeof parsed.error === 'string'
        ? parsed.error
        : `admin API answered HTTP ${response.status}${response.status === 401 ? ' (admin code rejected)' : ''}`;
    return {
      ok: false,
      status: response.status,
      body: parsed,
      error: message,
      ...(parsed && typeof parsed === 'object' && Array.isArray(parsed.errors) ? { errors: parsed.errors } : {}),
    };
  }
  return { request, baseUrl };
}
