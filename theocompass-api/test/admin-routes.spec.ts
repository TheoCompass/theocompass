import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import worker from '../src/index';

// Every /api/admin/* branch in src/index.ts must refuse a request from a
// deployment with no ADMIN_CODE. This table is the route inventory the source
// is checked against: scripts/check_admin_guards.py fails when the two
// disagree in either direction, so adding a branch without a row (or deleting
// a row without a branch) is a red check, not a code review.
//
// The host is deliberately not localhost: on localhost the documented "mod"
// fallback applies, and a missing gate would then look like a passing 200.

type Route = { method: string; path: string };

const ROUTES: Route[] = [
	{ method: 'GET', path: '/api/admin/denominations/matrix' },
	{ method: 'POST', path: '/api/admin/denominations/x1/import' },
	{ method: 'GET', path: '/api/admin/denominations' },
	{ method: 'GET', path: '/api/admin/denominations/x1' },
	{ method: 'PATCH', path: '/api/admin/questions/x1/options/x2/scoring' },
	{ method: 'PATCH', path: '/api/admin/questions/x1/scoring' },
	{ method: 'PATCH', path: '/api/admin/questions/x1/hidden' },
	{ method: 'POST', path: '/api/admin/questions/x1/import' },
	{ method: 'GET', path: '/api/admin/questions' },
	{ method: 'PATCH', path: '/api/admin/source-refs/1' },
	{ method: 'POST', path: '/api/admin/source-refs/bulk' },
	{ method: 'GET', path: '/api/admin/source-refs' },
];

const DEPLOYED = 'https://api.theocompass.example';
const LOCAL = 'http://localhost:8787';

/** The pool binds ADMIN_CODE; a deployment that never set it must not inherit that. */
function unconfiguredEnv(): typeof env {
	const copy = { ...env } as Record<string, unknown>;
	delete copy.ADMIN_CODE;
	return copy as typeof env;
}

async function dispatch(
	path: string,
	method: string,
	base: string,
	headers: Record<string, string> = {},
	targetEnv: typeof env = env,
): Promise<Response> {
	const ctx = createExecutionContext();
	const request = new Request(`${base}${path}`, { method, headers });
	const response = await worker.fetch(request, targetEnv, ctx);
	await waitOnExecutionContext(ctx);
	return response;
}

describe('admin routes fail closed without ADMIN_CODE', () => {
	it.each(ROUTES)('$method $path answers 503 admin_code_unset', async ({ method, path }) => {
		const response = await dispatch(path, method, DEPLOYED, {}, unconfiguredEnv());
		expect(response.status).toBe(503);
		const body = (await response.json()) as { ok?: boolean; code?: string };
		expect(body).toMatchObject({ ok: false, code: 'admin_code_unset' });
	});
});

// The same table on localhost, where the dev fallback is allowed: the route
// must get past the gate (any handler outcome except the gate's refusal is
// acceptable — an empty test database makes most of them 404 or 200).
describe('admin routes accept the local fallback on localhost', () => {
	it.each(ROUTES)('$method $path is not refused', async ({ method, path }) => {
		const response = await dispatch(path, method, LOCAL, { 'x-admin-code': 'mod' });
		expect([401, 503]).not.toContain(response.status);
	});
});
