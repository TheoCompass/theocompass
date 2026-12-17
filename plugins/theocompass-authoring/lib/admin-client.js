/**
 * Minimal admin-API client used to apply approved checklist items.
 *
 * The plugin never holds the admin code itself: it reads
 * `THEOCOMPASS_ADMIN_CODE` from the environment at call time and the API base
 * from the plugin config (`baseUrl`), `THEOCOMPASS_API_BASE`, or the local
 * `wrangler dev` default. No credential is ever returned to the model.
 *
 * @module theocompass-authoring/admin-client
 */

/** Default base URL for `wrangler dev` (the admin UI's local API). */
export const DEFAULT_BASE_URL = 'http://127.0.0.1:8787';

/**
 * Resolve client settings without exposing the code.
 * @param {unknown} config Plugin config.
 * @param {NodeJS.ProcessEnv} [env] Environment.
 * @returns {{baseUrl: string, hasAdminCode: boolean, adminCode: string}}
 */
export function resolveAdminConfig(config, env = process.env) {
  const configured =
    config && typeof config === 'object' && typeof /** @type {{baseUrl?: unknown}} */ (config).baseUrl === 'string'
      ? /** @type {{baseUrl: string}} */ (config).baseUrl
      : '';
  const fromEnv = typeof env.THEOCOMPASS_API_BASE === 'string' ? env.THEOCOMPASS_API_BASE : '';
  const baseUrl = (configured.trim() || fromEnv.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const adminCode = typeof env.THEOCOMPASS_ADMIN_CODE === 'string' ? env.THEOCOMPASS_ADMIN_CODE : '';
  return { baseUrl, hasAdminCode: adminCode !== '', adminCode };
}

/**
 * Create a client bound to one base URL and admin code.
 * @param {{baseUrl: string, adminCode: string, fetchImpl?: typeof fetch}} options
 */
export function createAdminClient({ baseUrl, adminCode, fetchImpl = globalThis.fetch }) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('No fetch implementation is available in this runtime.');
  }
  /**
   * @param {'GET'|'PATCH'|'POST'} method
   * @param {string} path
   * @param {object} [body]
   * @returns {Promise<{ok: boolean, status: number, body: any, error?: string, errors?: unknown[]}>}
   */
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
