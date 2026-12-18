import test from 'node:test';
import assert from 'node:assert/strict';
import { DEV_ADMIN_CODE, DEFAULT_BASE_URL, isLocalBaseUrl, resolveAdminConfig } from '../lib/admin-client.js';

test('local loopback base URL falls back to the wrangler dev code', () => {
  for (const baseUrl of ['http://127.0.0.1:8787', 'http://localhost:8787', 'http://[::1]:8787']) {
    const resolved = resolveAdminConfig({ baseUrl }, {});
    assert.equal(resolved.adminCode, DEV_ADMIN_CODE, baseUrl);
    assert.equal(resolved.hasAdminCode, true, baseUrl);
  }
  assert.equal(resolveAdminConfig({}, {}).baseUrl, DEFAULT_BASE_URL);
  assert.equal(isLocalBaseUrl('https://api.theocompass.org'), false);
  assert.equal(isLocalBaseUrl('not a url'), false);
});

test('a deployed API still requires THEOCOMPASS_ADMIN_CODE', () => {
  const resolved = resolveAdminConfig({ baseUrl: 'https://api.theocompass.org' }, {});
  assert.equal(resolved.hasAdminCode, false);
  assert.equal(resolved.adminCode, '');
  assert.equal(resolveAdminConfig({ baseUrl: 'https://api.theocompass.org' }, { THEOCOMPASS_ADMIN_CODE: ' secret ' }).adminCode, 'secret');
});

test('an explicit THEOCOMPASS_ADMIN_CODE wins even on loopback', () => {
  const resolved = resolveAdminConfig({ baseUrl: 'http://127.0.0.1:8787' }, { THEOCOMPASS_ADMIN_CODE: 'real-secret' });
  assert.equal(resolved.adminCode, 'real-secret');
  assert.equal(resolved.hasAdminCode, true);
  const envBase = resolveAdminConfig({}, { THEOCOMPASS_API_BASE: 'https://api.example.org/', THEOCOMPASS_ADMIN_CODE: 'x' });
  assert.equal(envBase.baseUrl, 'https://api.example.org');
});
