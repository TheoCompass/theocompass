import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import migrationSql from '../migrations/0010_selected_option_fk.sql?raw';
import { selectedOptionIds } from '../../shared/rules/answers.js';
import worker from '../src/index';

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const API = 'https://example.com';

// D1 exec splits on newlines and cannot see past the header comment, and a
// naive ';' split would cut the '; ' string literals inside the recursive
// backfill. Split on ';' while tracking single-quoted literals.
function splitStatements(sql: string): string[] {
  const body = sql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');
  const statements: string[] = [];
  let current = '';
  let inQuote = false;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    current += char;
    if (char === "'") {
      if (inQuote && body[index + 1] === "'") {
        current += body[index + 1];
        index += 1;
        continue;
      }
      inQuote = !inQuote;
    } else if (char === ';' && !inQuote) {
      const statement = current.slice(0, -1).trim();
      if (statement !== '') statements.push(statement);
      current = '';
    }
  }
  const tail = current.trim();
  if (tail !== '') statements.push(tail);
  return statements;
}

// 0010 itself is applied by test/setup.ts on the blank D1. What this spec needs
// to exercise is the part that runs again after every seed, so it applies only
// the marked backfill block -- the same slice scripts/generate_sql_seed.py
// extracts. Re-applying the whole file would hit the ALTERs twice.
function backfillSql(): string {
  const start = migrationSql.indexOf('-- BEGIN BACKFILL_SELECTED_OPTIONS');
  const end = migrationSql.indexOf('-- END BACKFILL_SELECTED_OPTIONS');
  if (start === -1 || end === -1) {
    throw new Error('0010 is missing the BEGIN/END BACKFILL_SELECTED_OPTIONS markers');
  }
  return migrationSql.slice(start, end);
}

async function applyBackfill(): Promise<void> {
  for (const statement of splitStatements(backfillSql())) {
    await env.DB.prepare(statement).run();
  }
}

async function dispatch(request: Request): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function ensureSchema(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS denominations (id TEXT PRIMARY KEY, name TEXT, family TEXT, founded_year TEXT, region_origin TEXT, description TEXT, is_active INTEGER, est_members_global REAL)',
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS questions (id TEXT PRIMARY KEY, category_code TEXT, priority_score REAL, full_text TEXT, include_quick INTEGER, display_order_quick REAL, include_standard INTEGER, display_order_standard REAL, include_deep INTEGER, display_order_deep REAL)',
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS answer_options (id TEXT PRIMARY KEY, question_id TEXT, answer_text TEXT, theological_label TEXT, description TEXT)',
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS denomination_answers (denomination_id TEXT, question_id TEXT, certainty TEXT, tolerance TEXT, PRIMARY KEY (denomination_id, question_id))',
    ),
    env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS denomination_selected_options (denomination_id TEXT, question_id TEXT, answer_text TEXT)',
    ),
  ]);
}

async function seedLegacy(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO denominations (id, name, family, is_active) VALUES ('DENOM_001', 'First Baptist', 'Baptist', 1)"),
    env.DB.prepare(
      "INSERT INTO questions (id, category_code, full_text, include_quick, display_order_quick, include_standard, display_order_standard, include_deep, display_order_deep) VALUES ('GOD_01', 'GOD', 'How do you describe God?', 1, 1, 1, 1, 1, 1)",
    ),
    env.DB.prepare("INSERT INTO answer_options (id, question_id, answer_text) VALUES ('GOD_01_A01', 'GOD_01', 'One God existing as three distinct, co-equal persons')"),
    env.DB.prepare("INSERT INTO answer_options (id, question_id, answer_text) VALUES ('GOD_01_A02', 'GOD_01', 'One God who plays three different roles or modes')"),
    env.DB.prepare("INSERT INTO answer_options (id, question_id, answer_text) VALUES ('GOD_01_A03', 'GOD_01', 'A single personal God who is not triune')"),
    // single exact match
    env.DB.prepare("INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES ('DENOM_001', 'GOD_01', 'One God existing as three distinct, co-equal persons')"),
  ]);
}

describe('selected-option backfill (migration 0010)', () => {
  beforeEach(async () => {
    await ensureSchema();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM denomination_selected_options'),
      env.DB.prepare('DELETE FROM denomination_answers'),
      env.DB.prepare('DELETE FROM answer_options'),
      env.DB.prepare('DELETE FROM questions'),
      env.DB.prepare('DELETE FROM denominations'),
    ]);
    await seedLegacy();
  });

  it('classifies single, joined and no-match rows', async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES ('DENOM_002', 'GOD_01', 'One God who plays three different roles or modes, A single personal God who is not triune')",
      ),
      env.DB.prepare(
        "INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES ('DENOM_003', 'GOD_01', 'One God existing as three distinct, co-equal persons; A single personal God who is not triune')",
      ),
      env.DB.prepare(
        "INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES ('DENOM_004', 'GOD_01', 'Something no option says')",
      ),
    ]);
    await applyBackfill();
    const rows = await env.DB.prepare(
      "SELECT denomination_id, answer_option_id, answer_option_ids FROM denomination_selected_options ORDER BY denomination_id",
    ).all<{ denomination_id: string; answer_option_id: string | null; answer_option_ids: string | null }>();
    const byId = new Map((rows.results ?? []).map((row) => [row.denomination_id, row]));
    expect(byId.get('DENOM_001')?.answer_option_id).toBe('GOD_01_A01');
    expect(byId.get('DENOM_001')?.answer_option_ids).toBeNull();
    expect(byId.get('DENOM_002')?.answer_option_id).toBeNull();
    expect(JSON.parse(byId.get('DENOM_002')?.answer_option_ids ?? '[]')).toEqual(['GOD_01_A02', 'GOD_01_A03']);
    expect(JSON.parse(byId.get('DENOM_003')?.answer_option_ids ?? '[]')).toEqual(['GOD_01_A01', 'GOD_01_A03']);
    expect(byId.get('DENOM_004')?.answer_option_id).toBeNull();
    expect(byId.get('DENOM_004')?.answer_option_ids).toBeNull();

    const report = await env.DB.prepare(
      'SELECT COUNT(*) AS total, SUM(answer_option_id IS NOT NULL) AS single, SUM(answer_option_ids IS NOT NULL) AS joined, SUM(answer_option_id IS NULL AND answer_option_ids IS NULL) AS nomatch FROM denomination_selected_options',
    ).first<{ total: number; single: number; joined: number; nomatch: number }>();
    expect(report).toEqual({ total: 4, single: 1, joined: 2, nomatch: 1 });
  });

  it('makes the matrix treat a joined cell as matched and keeps its option_id null', async () => {
    await env.DB.prepare(
      "INSERT INTO denominations (id, name, family, is_active) VALUES ('DENOM_002', 'Second Baptist', 'Baptist', 1)",
    ).run();
    await env.DB.prepare(
      "INSERT INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES ('DENOM_002', 'GOD_01', 'One God who plays three different roles or modes, A single personal God who is not triune')",
    ).run();
    await applyBackfill();
    const response = await dispatch(
      new IncomingRequest(`${API}/api/admin/denominations/matrix?mode=quick&active=1`, {
        headers: { 'X-Admin-Code': 'mod' },
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      cells: Array<{
        denomination_id: string;
        answer_text: string;
        option_id: string | null;
        matched: boolean;
      }>;
      warnings: unknown[];
    };
    const single = body.cells.find((cell) => cell.denomination_id === 'DENOM_001');
    const joined = body.cells.find((cell) => cell.denomination_id === 'DENOM_002');
    expect(single?.matched).toBe(true);
    expect(single?.option_id).toBe('GOD_01_A01');
    expect(joined?.matched).toBe(true);
    expect(joined?.option_id).toBeNull();
    expect(joined?.answer_text).toBe(
      'One God who plays three different roles or modes, A single personal God who is not triune',
    );
    expect(body.warnings).toHaveLength(0);
  });

  it('selectedOptionIds prefers ids and falls back to matching text', () => {
    const options = [
      { id: 'GOD_01_A01', answer_text: 'One God existing as three distinct, co-equal persons' },
      { id: 'GOD_01_A02', answer_text: 'One God who plays three different roles or modes' },
    ];
    expect(
      selectedOptionIds({ answer_text: 'x', answer_option_id: 'GOD_01_A02', answer_option_ids: null }, options),
    ).toEqual(['GOD_01_A02']);
    expect(
      selectedOptionIds({ answer_text: 'x', answer_option_id: null, answer_option_ids: '["GOD_01_A01","GOD_01_A02"]' }, options),
    ).toEqual(['GOD_01_A01', 'GOD_01_A02']);
    expect(
      selectedOptionIds({
        answer_text: 'One God who plays three different roles or modes, One God existing as three distinct, co-equal persons',
        answer_option_id: null,
        answer_option_ids: null,
      }, options),
    ).toEqual(['GOD_01_A02', 'GOD_01_A01']);
    expect(
      selectedOptionIds({ answer_text: 'not an option', answer_option_id: null, answer_option_ids: null }, options),
    ).toEqual([]);
  });
});