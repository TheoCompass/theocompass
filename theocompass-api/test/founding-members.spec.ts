import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const API = 'https://example.com';

async function dispatch(request: Request): Promise<Response> {
	const ctx = createExecutionContext();
	const response = await worker.fetch(request, env, ctx);
	await waitOnExecutionContext(ctx);
	return response;
}

function postSignup(body: unknown): Promise<Response> {
	return dispatch(
		new IncomingRequest(`${API}/api/founding-members`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		})
	);
}

function getList(code?: string, query = ''): Promise<Response> {
	const headers: Record<string, string> = {};
	if (code !== undefined) headers['X-Admin-Code'] = code;
	return dispatch(
		new IncomingRequest(`${API}/api/founding-members${query}`, { headers })
	);
}

async function storedEmails(): Promise<string[]> {
	const rows = await env.DB.prepare('SELECT email FROM founding_members ORDER BY id').all<{ email: string }>();
	return (rows.results ?? []).map((row) => row.email);
}

beforeEach(async () => {
	await env.DB.prepare('DELETE FROM founding_members').run();
});

describe('POST /api/founding-members', () => {
	it('stores a normalized signup with its source and locale', async () => {
		const response = await postSignup({
			email: '  Ada@Example.COM ',
			source: 'home',
			locale: 'en',
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });

		const row = await env.DB.prepare(
			'SELECT email, source, locale, created_at FROM founding_members'
		).first<{ email: string; source: string; locale: string | null; created_at: string }>();
		expect(row?.email).toBe('ada@example.com');
		expect(row?.source).toBe('home');
		expect(row?.locale).toBe('en');
		expect(row?.created_at).toBeTruthy();
	});

	it('accepts the results source', async () => {
		const response = await postSignup({ email: 'reader@example.com', source: 'results' });
		expect(response.status).toBe(200);
		const row = await env.DB.prepare('SELECT source FROM founding_members').first<{ source: string }>();
		expect(row?.source).toBe('results');
	});

	it('is idempotent: the same address twice keeps one row, original source, and the same success shape', async () => {
		expect((await postSignup({ email: 'ada@example.com', source: 'home' })).status).toBe(200);
		const second = await postSignup({
			email: 'ADA@example.com',
			source: 'results',
			locale: 'en',
		});
		expect(second.status).toBe(200);
		expect(await second.json()).toEqual({ ok: true });
		expect(await storedEmails()).toEqual(['ada@example.com']);
		const row = await env.DB.prepare('SELECT source FROM founding_members').first<{ source: string }>();
		expect(row?.source).toBe('home');
	});

	it.each([
		['missing at-sign', 'ada.example.com'],
		['missing domain dot', 'ada@example'],
		['two at-signs', 'ada@@example.com'],
		['whitespace inside', 'ada smith@example.com'],
		['empty', ''],
		['blank', '   '],
		['leading dot', '.ada@example.com'],
		['double dot', 'ada..smith@example.com'],
	])('rejects an invalid email (%s) with 400 and stores nothing', async (_label, email) => {
		const response = await postSignup({ email, source: 'home' });
		expect(response.status).toBe(400);
		expect(await storedEmails()).toEqual([]);
	});

	it('rejects a non-string email', async () => {
		const response = await postSignup({ email: 42, source: 'home' });
		expect(response.status).toBe(400);
	});

	it('rejects an over-long address and an over-long local part', async () => {
		const longEmail = `${'a'.repeat(250)}@example.com`;
		expect((await postSignup({ email: longEmail, source: 'home' })).status).toBe(400);

		const longLocal = `${'a'.repeat(65)}@example.com`;
		expect((await postSignup({ email: longLocal, source: 'home' })).status).toBe(400);
		expect(await storedEmails()).toEqual([]);
	});

	it('rejects an unknown or missing source', async () => {
		expect((await postSignup({ email: 'ada@example.com', source: 'newsletter' })).status).toBe(400);
		expect((await postSignup({ email: 'ada@example.com' })).status).toBe(400);
		expect(await storedEmails()).toEqual([]);
	});

	it('drops an invalid locale instead of rejecting the signup', async () => {
		const response = await postSignup({
			email: 'ada@example.com',
			source: 'home',
			locale: '<script>',
		});
		expect(response.status).toBe(200);
		const row = await env.DB.prepare('SELECT locale FROM founding_members').first<{ locale: string | null }>();
		expect(row?.locale).toBeNull();
	});

	it('treats a filled honeypot as success and stores nothing', async () => {
		const response = await postSignup({
			email: 'not-even-valid',
			source: 'nope',
			website: 'https://spam.example',
		});
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(await storedEmails()).toEqual([]);
	});

	it('rejects malformed JSON and non-object bodies', async () => {
		const badJson = await dispatch(
			new IncomingRequest(`${API}/api/founding-members`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: '{not json',
			})
		);
		expect(badJson.status).toBe(400);
		expect((await postSignup('ada@example.com')).status).toBe(400);
		expect((await postSignup(null)).status).toBe(400);
		expect(await storedEmails()).toEqual([]);
	});
});

describe('GET /api/founding-members', () => {
	beforeEach(async () => {
		await postSignup({ email: 'ada@example.com', source: 'home', locale: 'en' });
		await postSignup({ email: 'zoe@example.com', source: 'results', locale: 'zh-Hans' });
		await postSignup({ email: 'ada@example.com', source: 'results' });
	});

	it('refuses the list without the moderator code', async () => {
		const missing = await getList();
		expect(missing.status).toBe(401);
		const wrong = await getList('not-the-code');
		expect(wrong.status).toBe(401);
		const body = await wrong.json();
		expect(JSON.stringify(body)).not.toContain('ada@example.com');
	});

	it('returns the list oldest-first with the moderator code', async () => {
		const response = await getList('mod');
		expect(response.status).toBe(200);
		const body = (await response.json()) as {
			ok: boolean;
			total: number;
			members: { id: number; email: string; source: string; locale: string | null; createdAt: string }[];
		};
		expect(body.ok).toBe(true);
		expect(body.total).toBe(2);
		expect(body.members.map((m) => m.email)).toEqual(['ada@example.com', 'zoe@example.com']);
		expect(body.members[0]).toMatchObject({ source: 'home', locale: 'en' });
		expect(body.members[1]).toMatchObject({ source: 'results', locale: 'zh-Hans' });
		expect(typeof body.members[0].id).toBe('number');
		expect(body.members[0].createdAt).toBeTruthy();
	});

	it('exports the list as CSV for a mailing provider', async () => {
		const response = await getList('mod', '?format=csv');
		expect(response.status).toBe(200);
		expect(response.headers.get('Content-Type')).toContain('text/csv');
		expect(response.headers.get('Content-Disposition')).toContain('theocompass-founding-members.csv');
		const lines = (await response.text()).trim().split('\r\n');
		expect(lines[0]).toBe('email,source,locale,created_at');
		expect(lines).toHaveLength(3);
		expect(lines[1].startsWith('ada@example.com,home,en,')).toBe(true);
		expect(lines[2].startsWith('zoe@example.com,results,zh-Hans,')).toBe(true);
	});

	it('does not export without the moderator code', async () => {
		const response = await getList(undefined, '?format=csv');
		expect(response.status).toBe(401);
		expect(await response.text()).not.toContain('ada@example.com');
	});
});
