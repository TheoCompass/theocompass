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
  is_inferred?: number | boolean;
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

  it('stores an inferred reference without a URL and rejects an inferred reference that carries one', async () => {
    const created = await dispatch(
      adminRequest('/api/admin/source-refs', {
        method: 'POST',
        body: JSON.stringify({
          table_name: 'denominations',
          row_id: 'DENOM_001',
          field_name: 'founded_year',
          citation_text: 'Inferred from early Baptist records',
          url: null,
          retrieved_at: null,
          is_inferred: true,
        }),
      }),
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { ok: boolean; ref: Ref };
    expect(createdBody.ok).toBe(true);
    expect(Boolean(createdBody.ref.is_inferred)).toBe(true);
    expect(createdBody.ref.url).toBeNull();
    const stored = await list('denominations', 'DENOM_001');
    expect(stored).toHaveLength(1);
    expect(Boolean(stored[0]?.is_inferred)).toBe(true);

    const rejected = await dispatch(
      adminRequest('/api/admin/source-refs', {
        method: 'POST',
        body: JSON.stringify({
          table_name: 'denominations',
          row_id: 'DENOM_001',
          field_name: 'founded_year',
          citation_text: 'An inferred basis cannot carry a URL',
          url: 'https://example.org/not-allowed',
          is_inferred: 1,
        }),
      }),
    );
    expect(rejected.status).toBe(422);
    const rejectedBody = (await rejected.json()) as { errors: Array<{ rule: string }> };
    expect(rejectedBody.errors.some((entry) => entry.rule === 'source_ref_inferred_url')).toBe(true);
    expect(await list('denominations', 'DENOM_001')).toHaveLength(1);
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

  it('accepts only the answer datum field on denomination_answers', async () => {
    const ok = await dispatch(
      adminRequest('/api/admin/source-refs', {
        method: 'POST',
        body: JSON.stringify({
          ...citation,
          table_name: 'denomination_answers',
          row_id: 'DENOM_001|GOD_01',
          field_name: 'answer',
        }),
      }),
    );
    expect(ok.status).toBe(201);
    // Certainty and tolerance are judgments about the answer, not citable data.
    for (const field_name of ['certainty', 'tolerance']) {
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
      expect(response.status).toBe(422);
      const body = (await response.json()) as { errors: Array<{ rule: string; message: string }> };
      const error = body.errors.find((entry) => entry.rule === 'source_ref_field');
      expect(error?.message).toBe(`"${field_name}" is not one of answer for denomination_answers`);
    }
    expect(await list('denomination_answers', 'DENOM_001|GOD_01')).toHaveLength(1);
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
    expect(error?.message).toBe('"vibes" is not one of answer for denomination_answers');
  });

  it('returns 401 without X-Admin-Code', async () => {
    const response = await dispatch(
      new IncomingRequest(`${API}/api/admin/source-refs?table=questions`, { method: 'GET' }),
    );
    expect(response.status).toBe(401);
  });

  it('stores written sources with their evidence strength and defaults to secondary', async () => {
    const primary = await dispatch(
      adminRequest('/api/admin/source-refs', {
        method: 'POST',
        body: JSON.stringify({ ...citation, source_strength: 'primary' }),
      }),
    );
    expect(primary.status).toBe(201);
    const primaryBody = (await primary.json()) as { ref: Ref & { source_strength: string } };
    expect(primaryBody.ref.source_strength).toBe('primary');

    const plain = await dispatch(
      adminRequest('/api/admin/source-refs', {
        method: 'POST',
        body: JSON.stringify({ ...citation, citation_text: 'Another written source' }),
      }),
    );
    expect(plain.status).toBe(201);
    const plainBody = (await plain.json()) as { ref: Ref & { source_strength: string } };
    expect(plainBody.ref.source_strength).toBe('secondary');

    const bad = await dispatch(
      adminRequest('/api/admin/source-refs', {
        method: 'POST',
        body: JSON.stringify({ ...citation, citation_text: 'Bad strength', source_strength: 'inferred' }),
      }),
    );
    expect(bad.status).toBe(422);
  });

  it('records a whole scope of citations in one bulk write, skipping duplicates and rejecting bad rows', async () => {
    const rows = [
      { ...citation, citation_text: 'Primary confession', source_strength: 'primary' },
      { ...citation, field_name: 'answer_text', row_id: 'GOD_01', citation_text: 'Secondary commentary' },
      { ...citation, citation_text: 'Primary confession', source_strength: 'primary' },
      { ...citation, citation_text: '', row_id: 'GOD_02' },
    ];
    const response = await dispatch(
      adminRequest('/api/admin/source-refs/bulk', {
        method: 'POST',
        body: JSON.stringify({ refs: rows }),
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: boolean;
      inserted: number;
      skipped: number;
      rejected: Array<{ index: number }>;
    };
    expect(body.ok).toBe(true);
    expect(body.inserted).toBe(2);
    expect(body.skipped).toBe(1);
    expect(body.rejected.map((entry) => entry.index)).toEqual([3]);
    expect(await list()).toHaveLength(2);

    // Retrying the same batch stores nothing new.
    const retry = await dispatch(
      adminRequest('/api/admin/source-refs/bulk', {
        method: 'POST',
        body: JSON.stringify({ refs: rows.slice(0, 2) }),
      }),
    );
    expect(retry.status).toBe(201);
    const retryBody = (await retry.json()) as { inserted: number; skipped: number };
    expect(retryBody.inserted).toBe(0);
    expect(retryBody.skipped).toBe(2);
  });

  it('requires an array of refs and the admin code for the bulk route', async () => {
    const empty = await dispatch(
      adminRequest('/api/admin/source-refs/bulk', { method: 'POST', body: JSON.stringify({ refs: [] }) }),
    );
    expect(empty.status).toBe(400);
    const unauthenticated = await dispatch(
      new IncomingRequest(`${API}/api/admin/source-refs/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refs: [citation] }),
      }),
    );
    expect(unauthenticated.status).toBe(401);
  });
});
