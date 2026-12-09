import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveCredentials, resolveDatabaseId } from '../lib/config.js';
import {
  D1ApiError,
  assertReadOnlySelect,
  createD1Client,
  guardedSelect,
  rowsToObjects,
} from '../lib/d1.js';

const DATABASE_ID = '256b4e36-633c-46fa-8ec7-9e79eba91823';
const ACCOUNT_ID = 'a'.repeat(32);
const TOKEN = 'test-token-value';

/** A fetch stub that records each request and returns one canned response. */
function fakeFetch({ status = 200, body = '', contentType = 'application/json' } = {}) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return new Response(text, {
      status,
      headers: { 'content-type': contentType },
    });
  };
  impl.calls = calls;
  return impl;
}

function okBody(sql = 'SELECT 1') {
  return {
    success: true,
    errors: [],
    result: [
      {
        success: true,
        results: { columns: ['value'], rows: [[1]] },
        meta: { duration: 0.1, sql },
      },
    ],
  };
}

test('guardedSelect wraps a SELECT in the LIMIT 1001 guard', () => {
  assert.equal(guardedSelect('SELECT 1'), 'SELECT * FROM (\nSELECT 1\n) LIMIT 1001');
  assert.equal(
    guardedSelect('  SELECT 1;  '),
    'SELECT * FROM (\nSELECT 1\n) LIMIT 1001',
  );
});

test('assertReadOnlySelect rejects writes and stacked statements', () => {
  assert.throws(() => assertReadOnlySelect('DELETE FROM denominations'), /non-read-only/i);
  assert.throws(() => assertReadOnlySelect('SELECT 1; DROP TABLE denominations'), /multi-statement/i);
  assert.throws(() => assertReadOnlySelect('  '), /empty/i);
  assert.equal(assertReadOnlySelect('WITH q AS (SELECT 1) SELECT * FROM q'), 'WITH q AS (SELECT 1) SELECT * FROM q');
});

test('client posts to the D1 /raw endpoint with the guarded SQL', async () => {
  const fetchImpl = fakeFetch({ body: okBody() });
  const client = createD1Client({
    accountId: ACCOUNT_ID,
    databaseId: DATABASE_ID,
    token: TOKEN,
    fetchImpl,
  });

  const result = await client.query('SELECT 1');

  assert.deepEqual(result.columns, ['value']);
  assert.deepEqual(result.rows, [[1]]);
  assert.equal(fetchImpl.calls.length, 1);
  const [{ url, init }] = fetchImpl.calls;
  assert.equal(
    url,
    'https://api.cloudflare.com/client/v4/accounts/' +
      ACCOUNT_ID +
      '/d1/database/' +
      DATABASE_ID +
      '/raw',
  );
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, 'Bearer ' + TOKEN);
  assert.equal(init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(init.body), { sql: 'SELECT * FROM (\nSELECT 1\n) LIMIT 1001' });
});

test('client surfaces the HTTP status and D1 error message', async () => {
  const fetchImpl = fakeFetch({
    status: 403,
    body: {
      success: false,
      errors: [{ code: 10000, message: 'Authentication error' }],
    },
  });
  const client = createD1Client({
    accountId: ACCOUNT_ID,
    databaseId: DATABASE_ID,
    token: TOKEN,
    fetchImpl,
  });

  await assert.rejects(
    () => client.query('SELECT 1'),
    (error) => {
      assert.ok(error instanceof D1ApiError);
      assert.equal(error.httpStatus, 403);
      assert.match(error.message, /HTTP 403/);
      assert.match(error.message, /Authentication error/);
      assert.match(error.message, /10000/);
      return true;
    },
  );
});

test('client redacts the token from an upstream error', async () => {
  const fetchImpl = fakeFetch({
    status: 400,
    body: {
      success: false,
      errors: [{ code: 7500, message: 'bad token ' + TOKEN }],
    },
  });
  const client = createD1Client({
    accountId: ACCOUNT_ID,
    databaseId: DATABASE_ID,
    token: TOKEN,
    fetchImpl,
  });

  await assert.rejects(
    () => client.query('SELECT 1'),
    (error) => {
      assert.doesNotMatch(error.message, new RegExp(TOKEN));
      assert.match(error.message, /<redacted>/);
      return true;
    },
  );
});

test('client reports a non-JSON body with the HTTP status', async () => {
  const fetchImpl = fakeFetch({ status: 502, body: '<html>bad gateway</html>', contentType: 'text/html' });
  const client = createD1Client({
    accountId: ACCOUNT_ID,
    databaseId: DATABASE_ID,
    token: TOKEN,
    fetchImpl,
  });

  await assert.rejects(() => client.query('SELECT 1'), /HTTP 502/);
});

test('client reports a per-statement failure', async () => {
  const fetchImpl = fakeFetch({
    body: {
      success: true,
      result: [{ success: false, error: 'no such table: missing', results: {} }],
    },
  });
  const client = createD1Client({
    accountId: ACCOUNT_ID,
    databaseId: DATABASE_ID,
    token: TOKEN,
    fetchImpl,
  });

  await assert.rejects(
    () => client.query('SELECT 1'),
    (error) => {
      assert.equal(error.httpStatus, 200);
      assert.match(error.message, /no such table: missing/);
      return true;
    },
  );
});

test('resolveCredentials names the missing environment variable', () => {
  assert.throws(() => resolveCredentials({}), /CLOUDFLARE_ACCOUNT_ID/);
  assert.throws(
    () => resolveCredentials({ CLOUDFLARE_ACCOUNT_ID: ACCOUNT_ID }),
    /CLOUDFLARE_D1_TOKEN/,
  );
  assert.throws(
    () => resolveCredentials({ CLOUDFLARE_ACCOUNT_ID: 'nope', CLOUDFLARE_D1_TOKEN: TOKEN }),
    /32-hex/,
  );
  assert.deepEqual(
    resolveCredentials({ CLOUDFLARE_ACCOUNT_ID: ACCOUNT_ID, CLOUDFLARE_D1_TOKEN: TOKEN }),
    { accountId: ACCOUNT_ID, token: TOKEN },
  );
});

test('resolveDatabaseId requires a D1 UUID', () => {
  assert.throws(() => resolveDatabaseId({}), /databaseId is required/);
  assert.throws(() => resolveDatabaseId({ databaseId: 'not-a-uuid' }), /not a D1 database UUID/);
  assert.equal(resolveDatabaseId({ databaseId: DATABASE_ID.toUpperCase() }), DATABASE_ID);
});

test('rowsToObjects keys positional rows by column name', () => {
  assert.deepEqual(
    rowsToObjects(['a', 'b'], [
      [1, 'x'],
      [2, null],
    ]),
    [
      { a: 1, b: 'x' },
      { a: 2, b: null },
    ],
  );
});
