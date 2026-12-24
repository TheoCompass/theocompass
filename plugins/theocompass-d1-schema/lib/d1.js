const API_BASE = 'https://api.cloudflare.com/client/v4';
export class D1ApiError extends Error {
  constructor({ httpStatus, messages }) {
    const detail = messages.length > 0 ? messages.join('; ') : 'unknown error';
    super('D1 API error (HTTP ' + httpStatus + '): ' + detail);
    this.name = 'D1ApiError';
    this.httpStatus = httpStatus;
    this.d1Messages = messages;
  }
}
export function redact(text, token) {
  if (token === '') return text;
  return String(text).split(token).join('<redacted>');
}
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
export function guardedSelect(innerSql) {
  const statement = assertReadOnlySelect(innerSql);
  return 'SELECT * FROM (\n' + statement + '\n) LIMIT 1001';
}
export function rowsToObjects(columns, rows) {
  return rows.map((row) => {
    const object = {};
    for (let i = 0; i < columns.length; i += 1) object[columns[i]] = row[i];
    return object;
  });
}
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
