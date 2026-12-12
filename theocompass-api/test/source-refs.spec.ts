import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../src/index';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const API = 'https://example.com';
const ADMIN_CODE = 'mod';

async function dispatch(request: Request): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

function adminRequest(path: string, init: RequestInit = {}): Request {
  return new IncomingRequest(`${API}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Admin-Code': ADMIN_CODE,
      ...(init.headers ?? {}),
    },
  });
}

const citation = {
  table_name: 'questions',
  row_id: 'GOD_01',
  citation_text: 'Master questionnaire, row 12',
  url: 'https://example.org/master',
  retrieved_at: '2026-01-05',
};

type Ref = {
  id: number;
  table_name: string;
  row_id: string;
  field_name: string | null;
  citation_text: string;
  url: string | null;
  retrieved_at: string | null;
};

async function ensureSchema(): Promise<void> {
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS source_refs (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       table_name TEXT NOT NULL,
       row_id TEXT NOT NULL,
       field_name TEXT,
       citation_text TEXT NOT NULL,
       url TEXT,
       retrieved_at TEXT,
       created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
     )`,
  ).run();
  await env.DB.prepare(
    'CREATE INDEX IF NOT EXISTS idx_source_refs_row ON source_refs(table_name, row_id)',
  ).run();
}

async function list(table = 'questions', row = 'GOD_01'): Promise<Ref[]> {
  const response = await dispatch(
    adminRequest(`/api/admin/source-refs?table=${table}&row=${row}`),
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as { refs: Ref[] };
  return body.refs;
}

beforeEach(async () => {
  await ensureSchema();
  await env.DB.prepare('DELETE FROM source_refs').run();
});

describe('source references', () => {
  it('creates, lists, updates and deletes a reference', async () => {
    const created = await dispatch(
      adminRequest('/api/admin/source-refs', {
        method: 'POST',
        body: JSON.stringify(citation),
      }),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { ok: boolean; ref: Ref };
    expect(createdBody.ok).toBe(true);
    expect(createdBody.ref.citation_text).toBe(citation.citation_text);
    expect(createdBody.ref.field_name).toBeNull();

    const listed = await list();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(createdBody.ref.id);

    const updated = await dispatch(
      adminRequest(`/api/admin/source-refs/${createdBody.ref.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ citation_text: 'Corrected citation' }),
      }),
    );
    expect(updated.status).toBe(200);
    const updatedBody = (await updated.json()) as { ref: Ref };
    expect(updatedBody.ref.citation_text).toBe('Corrected citation');
    expect(updatedBody.ref.url).toBe('https://example.org/master');

    const deleted = await dispatch(
      adminRequest(`/api/admin/source-refs/${createdBody.ref.id}`, { method: 'DELETE' }),
    );
    expect(deleted.status).toBe(200);
    expect(await list()).toHaveLength(0);
  });

  it('rejects an empty citation with 422 and writes nothing', async () => {
    const response = await dispatch(
      adminRequest('/api/admin/source-refs', {
        method: 'POST',
        body: JSON.stringify({ ...citation, citation_text: '   ' }),
      }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as {
      ok: boolean;
      errors: Array<{ column: string; rule: string }>;
    };
    expect(body.ok).toBe(false);
    expect(body.errors.some((entry) => entry.rule === 'source_ref_citation')).toBe(true);
    expect(await list()).toHaveLength(0);
  });

  it('rejects a non-http URL with 422', async () => {
    const response = await dispatch(
      adminRequest('/api/admin/source-refs', {
        method: 'POST',
        body: JSON.stringify({ ...citation, url: 'javascript:alert(1)' }),
      }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { errors: Array<{ rule: string }> };
    expect(body.errors.some((entry) => entry.rule === 'source_ref_url')).toBe(true);
  });

  it('rejects a table outside the allowed set with 422', async () => {
    const response = await dispatch(
      adminRequest('/api/admin/source-refs', {
        method: 'POST',
        body: JSON.stringify({ ...citation, table_name: 'quiz_events' }),
      }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { errors: Array<{ rule: string }> };
    expect(body.errors.some((entry) => entry.rule === 'source_ref_table')).toBe(true);
  });

  it('accepts the three datum fields on denomination_answers', async () => {
    for (const field_name of ['answer', 'certainty', 'tolerance']) {
      const response = await dispatch(
        adminRequest('/api/admin/source-refs', {
          method: 'POST',
          body: JSON.stringify({
            ...citation,
            table_name: 'denomination_answers',
            row_id: 'DENOM_001|GOD_01',
            field_name,
          }),
        }),
      );
      expect(response.status).toBe(201);
    }
    expect(await list('denomination_answers', 'DENOM_001|GOD_01')).toHaveLength(3);
  });

  it('rejects an invented field name on denomination_answers', async () => {
    const response = await dispatch(
      adminRequest('/api/admin/source-refs', {
        method: 'POST',
        body: JSON.stringify({
          ...citation,
          table_name: 'denomination_answers',
          row_id: 'DENOM_001|GOD_01',
          field_name: 'vibes',
        }),
      }),
    );
    expect(response.status).toBe(422);
    const body = (await response.json()) as { errors: Array<{ rule: string; message: string }> };
    const error = body.errors.find((entry) => entry.rule === 'source_ref_field');
    expect(error?.message).toContain('answer, certainty, tolerance');
  });

  it('returns 401 without X-Admin-Code', async () => {
    const response = await dispatch(
      new IncomingRequest(`${API}/api/admin/source-refs?table=questions`, { method: 'GET' }),
    );
    expect(response.status).toBe(401);
  });
});
