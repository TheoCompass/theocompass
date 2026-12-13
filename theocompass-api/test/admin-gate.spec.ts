import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index';
import { invalidateRoadmapCache } from '../src/roadmap';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const API = 'https://example.com';
const LOCAL = 'http://localhost:8787';

/**
 * A deployment that never ran `wrangler secret put ADMIN_CODE`. The pool binds
 * ADMIN_CODE so the rest of the suite keeps working; this spec removes it to
 * prove the worker fails closed instead of accepting the README's code.
 */
function unconfiguredEnv(): typeof env {
	const copy = { ...env } as Record<string, unknown>;
	delete copy.ADMIN_CODE;
	return copy as typeof env;
}

async function dispatch(request: Request, targetEnv: typeof env = env): Promise<Response> {
	const ctx = createExecutionContext();
	const response = await worker.fetch(request, targetEnv, ctx);
	await waitOnExecutionContext(ctx);
	return response;
}

function unlock(body: unknown, base: string, targetEnv: typeof env = env): Promise<Response> {
	return dispatch(
		new IncomingRequest(`${base}/api/roadmap/unlock`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		}),
		targetEnv
	);
}

function patchTask(
	code: string | undefined,
	base: string,
	targetEnv: typeof env = env
): Promise<Response> {
	const headers: Record<string, string> = { 'Content-Type': 'application/json' };
	if (code !== undefined) headers['X-Admin-Code'] = code;
	return dispatch(
		new IncomingRequest(`${base}/api/roadmap/tasks/p0-02`, {
			method: 'PATCH',
			headers,
			body: JSON.stringify({ status: 'implemented_local' }),
		}),
		targetEnv
	);
}

beforeEach(async () => {
	invalidateRoadmapCache();
	await env.DB.batch([
		env.DB.prepare('DELETE FROM roadmap_tasks'),
		env.DB.prepare('DELETE FROM roadmap_phases'),
		env.DB.prepare(
			'INSERT INTO roadmap_phases (phase_index, title, label, goal) VALUES (0, ?, ?, ?)'
		).bind('Phase 0', 'Beta Hardening', 'Fix immediate gaps.'),
		env.DB.prepare(
			`INSERT INTO roadmap_tasks (id, phase_index, task_index, sheet_id, name, description, type, owner_role, status)
			 VALUES ('p0-02', 0, 2, '0.2', 'Task', 'Description', 'Code', 'Verify it.', 'not_started')`
		),
	]);
});

describe('a worker with no ADMIN_CODE', () => {
	it('refuses the documented code on a deployed host with 503 admin_code_unset', async () => {
		const response = await patchTask('mod', API, unconfiguredEnv());

		expect(response.status).toBe(503);
		expect(await response.json()).toMatchObject({
			ok: false,
			code: 'admin_code_unset',
		});
	});

	it('refuses the body-code unlock path the same way', async () => {
		const response = await unlock({ code: 'mod' }, API, unconfiguredEnv());

		expect(response.status).toBe(503);
		expect(await response.json()).toMatchObject({ code: 'admin_code_unset' });
	});

	it('still honours the documented code on a local host (wrangler dev)', async () => {
		const patched = await patchTask('mod', LOCAL, unconfiguredEnv());
		expect(patched.status).toBe(200);

		const unlocked = await unlock({ code: 'mod' }, LOCAL, unconfiguredEnv());
		expect(unlocked.status).toBe(200);
		expect(await unlocked.json()).toEqual({
			status: 'success',
			data: { unlocked: true },
		});
	});
});

describe('a worker with ADMIN_CODE set', () => {
	it('accepts the configured code', async () => {
		expect((await patchTask('mod', API)).status).toBe(200);
		expect((await unlock({ code: 'mod' }, API)).status).toBe(200);
	});

	it('still answers 401 for a wrong code', async () => {
		const wrong = await patchTask('not-the-code', API);
		expect(wrong.status).toBe(401);
		expect(await wrong.json()).toEqual({ ok: false, error: 'Invalid admin code.' });

		expect((await unlock({ code: 'not-the-code' }, API)).status).toBe(401);
		expect((await unlock({}, API)).status).toBe(401);
	});
});

describe('the dev profile route', () => {
	const devProfile = (base: string, query = '?id=DENOM_001') =>
		dispatch(new IncomingRequest(`${base}/api/dev/profile${query}`, { method: 'GET' }));

	it('is 404 on a deployment host, before it touches the database', async () => {
		const response = await devProfile(API);
		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ error: 'Not found' });
	});

	it('still answers on localhost', async () => {
		const response = await devProfile(LOCAL, '');
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: 'Missing id parameter' });
	});

	it('reaches the database path on localhost and 404s an unknown id', async () => {
		const response = await devProfile(LOCAL, '?id=NOT_A_DENOMINATION');
		expect(response.status).toBe(404);
		expect((await response.json() as { error?: string }).error).toContain('NOT_A_DENOMINATION');
	});
});
