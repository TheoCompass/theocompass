/**
 * Minimal Cloudflare D1 HTTP client used by every tool.
 *
 * This module speaks the D1 HTTP API directly:
 * `POST /accounts/{account}/d1/database/{db}/raw`. It does not import dsh-d1
 * or any other plugin, so the two packages can be installed independently.
 *
 * Two guarantees are enforced here rather than left to callers:
 *
 * 1. **Read-only.** {@link guardedSelect} accepts only a single SELECT / WITH /
 *    EXPLAIN statement and wraps it as `SELECT * FROM (…) LIMIT 1001`. Every
 *    query in `lib/queries.js` is a fixed constant; no tool accepts SQL from
 *    the model.
 * 2. **Loud failures.** Any non-2xx response, `success: false`, or failed
 *    statement throws {@link D1ApiError} carrying the HTTP status and the D1
 *    error message(s). The API token is redacted from every message.
 *
 * @module theocompass-d1-schema/d1
 */

const API_BASE = 'https://api.cloudflare.com/client/v4';

/** A D1 API failure with the HTTP status and the upstream error text. */
export class D1ApiError extends Error {
  /**
   * @param {object} details
   * @param {number} details.httpStatus HTTP status returned by Cloudflare.
   * @param {string[]} details.messages Upstream error messages, already redacted.
   * @param {number | undefined} [details.status] Optional HTTP status (alias kept for callers).
   */
  constructor({ httpStatus, messages }) {
    const detail = messages.length > 0 ? messages.join('; ') : 'unknown error';
    super('D1 API error (HTTP ' + httpStatus + '): ' + detail);
    this.name = 'D1ApiError';
    this.httpStatus = httpStatus;
    this.d1Messages = messages;
  }
}

/** Replace the token wherever it appears in an upstream string. */
export function redact(text, token) {
  if (token === '') return text;
  return String(text).split(token).join('<redacted>');
}

/**
 * Refuse anything that is not a single read-only statement.
 *
 * The SQL in this plugin is static, so this is defence in depth: it makes a
 * future accidental write visible immediately rather than relying on the
 * D1 token's own permissions.
 *
 * @param {string} sql Candidate statement.
 * @returns {string} The trimmed statement without a trailing semicolon.
 */
export function assertReadOnlySelect(sql) {
  if (typeof sql !== 'string') {
    throw new Error('refusing to run non-string SQL.');
  }
  const trimmed = sql.trim();
  if (trimmed === '') {
    throw new Error('refusing to run empty SQL.');
  }
  const withoutTrailing = trimmed.replace(/;\s*$/, '');
  if (withoutTrailing.includes(';')) {
    throw new Error('refusing to run multi-statement SQL.');
  }
  if (!/^(SELECT|WITH|EXPLAIN)\b/i.test(withoutTrailing)) {
    throw new Error(
      'refusing to run non-read-only SQL (only SELECT / WITH / EXPLAIN are allowed): ' +
        withoutTrailing.slice(0, 80),
    );
  }
  return withoutTrailing;
}

/**
 * Wrap a read-only statement in the mandatory row guard.
 *
 * @param {string} innerSql A single SELECT / WITH / EXPLAIN statement.
 * @returns {string} `SELECT * FROM (inner) LIMIT 1001`.
 */
export function guardedSelect(innerSql) {
  const statement = assertReadOnlySelect(innerSql);
  return 'SELECT * FROM (\n' + statement + '\n) LIMIT 1001';
}

/**
 * Turn positional D1 rows into objects keyed by the returned column names.
 *
 * @param {string[]} columns Column names.
 * @param {unknown[][]} rows Positional rows.
 * @returns {Record<string, unknown>[]} Object rows.
 */
export function rowsToObjects(columns, rows) {
  return rows.map((row) => {
    /** @type {Record<string, unknown>} */
    const object = {};
    for (let i = 0; i < columns.length; i += 1) object[columns[i]] = row[i];
    return object;
  });
}

/** Narrow one D1 `/raw` statement result without trusting its shape. */
function readStatement(statement) {
  const rec = typeof statement === 'object' && statement !== null ? statement : {};
  const results = typeof rec.results === 'object' && rec.results !== null ? rec.results : {};
  const columns = Array.isArray(results.columns) ? results.columns.map((column) => String(column)) : [];
  const rows = Array.isArray(results.rows)
    ? results.rows.map((row) => (Array.isArray(row) ? row : [row]))
    : [];
  return {
    columns,
    rows,
    meta: typeof rec.meta === 'object' && rec.meta !== null ? rec.meta : {},
    success: rec.success === true,
    error: typeof rec.error === 'string' ? rec.error : '',
  };
}

/** Join the upstream `errors` array into printable messages. */
function errorMessages(payload) {
  const errors = Array.isArray(payload?.errors) ? payload.errors : [];
  return errors
    .map((entry) => {
      if (typeof entry === 'object' && entry !== null) {
        const message = entry.message === undefined ? '' : String(entry.message);
        const code = entry.code === undefined ? '' : ' [code ' + String(entry.code) + ']';
        return message + code;
      }
      return String(entry);
    })
    .map((message) => message.trim())
    .filter((message) => message !== '');
}

/**
 * Create a stateless D1 client bound to one database.
 *
 * @param {object} options
 * @param {string} options.accountId Cloudflare account id.
 * @param {string} options.databaseId D1 database UUID.
 * @param {string} options.token Cloudflare API token.
 * @param {typeof fetch} [options.fetchImpl] Injectable fetch for tests.
 * @param {number} [options.timeoutMs] Per-request timeout (default 30 s).
 * @returns {{ query: (innerSql: string, options?: { signal?: AbortSignal }) => Promise<{ columns: string[], rows: unknown[][], meta: Record<string, unknown> }> }} Client.
 */
export function createD1Client({
  accountId,
  databaseId,
  token,
  fetchImpl = globalThis.fetch,
  timeoutMs = 30_000,
}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('theocompass-d1-schema: global fetch is unavailable in this Node runtime.');
  }

  return {
    /**
     * Run one guarded read-only query.
     *
     * @param {string} innerSql A SELECT/WITH/EXPLAIN statement.
     * @param {{ signal?: AbortSignal }} [options] Caller cancellation signal.
     * @returns {Promise<{ columns: string[], rows: unknown[][], meta: Record<string, unknown> }>} Result.
     */
    async query(innerSql, options = {}) {
      const sql = guardedSelect(innerSql);
      const url =
        API_BASE +
        '/accounts/' +
        encodeURIComponent(accountId) +
        '/d1/database/' +
        encodeURIComponent(databaseId) +
        '/raw';

      const timer = new AbortController();
      const handle = setTimeout(() => timer.abort(), timeoutMs);
      const caller = options.signal;
      const signal =
        caller === undefined ? timer.signal : AbortSignal.any([timer.signal, caller]);

      let response;
      let text = '';
      try {
        response = await fetchImpl(url, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ sql }),
          signal,
        });
        text = await response.text();
      } catch (error) {
        if (caller?.aborted === true) {
          throw new Error('D1 request cancelled before it completed.');
        }
        if (timer.signal.aborted) {
          throw new Error('D1 request timed out after ' + timeoutMs + 'ms.');
        }
        const reason = error instanceof Error ? error.message : String(error);
        // Never include the request (and therefore the token) in the message.
        throw new Error('D1 request failed: ' + redact(reason, token));
      } finally {
        clearTimeout(handle);
      }

      let payload;
      try {
        payload = text === '' ? {} : JSON.parse(text);
      } catch {
        throw new D1ApiError({
          httpStatus: response.status,
          messages: ['response was not valid JSON'],
        });
      }

      const topLevelError = payload?.success !== true;
      const result = Array.isArray(payload?.result) ? payload.result : [];

      if (!response.ok || topLevelError || result.length === 0) {
        const messages = errorMessages(payload);
        if (messages.length === 0) {
          messages.push(
            result.length === 0 ? 'no result statements returned' : 'upstream reported failure',
          );
        }
        throw new D1ApiError({
          httpStatus: response.status,
          messages: messages.map((message) => redact(message, token)),
        });
      }

      const statement = readStatement(result[result.length - 1]);
      if (!statement.success) {
        const upstream = statement.error !== '' ? statement.error : 'statement reported failure';
        throw new D1ApiError({
          httpStatus: response.status,
          messages: [redact(upstream, token)],
        });
      }

      return { columns: statement.columns, rows: statement.rows, meta: statement.meta };
    },
  };
}
