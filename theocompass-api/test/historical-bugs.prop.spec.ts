/**
 * Pass 2 — property tests for historical scoring/rules/API bug classes.
 * Each case cites the fix commit (or scoring-calibration-audit.md) it guards.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import worker from '../src/index';
import { TC_DIMS, DIM_TO_CACHE_KEY, buildUserProfile, scoreDenominations, type ProfileDenomination } from '../src/calculate-engine';
import { applySplitDrag, schismFactor } from '../src/split-scores';
import { toleranceImportance, certaintyImportance, certaintyScore, toleranceScore } from '../../shared/rules/axis-scores.js';
import { AXIS_KEYS, validateScoring, scoringVector } from '../../shared/rules/scoring.js';
import { calibrateMatchPercentage, SCORE_CALIBRATION_EXPONENT } from '../../shared/rules/match-calibration.js';
import { selectedOptionIds, splitMultiSelect } from '../../shared/rules/answers.js';
import { d1QuotaScope, d1QuotaResponse, nextUtcMidnight, secondsUntil } from '../src/d1-errors';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(0x4f1c0de);
const int = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)];
const shuffle = <T>(items: readonly T[]): T[] => [...items].sort(() => (rng() < 0.5 ? -1 : 1));

// ---------------------------------------------------------------- 1. f5998ae / e12ad01 (F17 amplitudes): importance curves
const CURVE_VALUES: Array<number | null | string | undefined> = [-100, -1, 0, 0.25, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 10, NaN, Infinity, -Infinity, null, '2'];
describe('historical bug classes (parameterized properties)', () => {
  it.each(CURVE_VALUES.map((x, i) => [i, x] as const))('certainty/tolerance importance curve and monotonicity #%i', (_i, x) => {
    const c = Number(x);
    const t = Number(x);
    if (Number.isFinite(c)) {
      expect(certaintyImportance(x)).toBeCloseTo(1 + c / 3, 12);
      expect(certaintyImportance(x)).toBeLessThanOrEqual(certaintyImportance(c + 0.5));
    } else expect(certaintyImportance(x)).toBe(1);
    if (Number.isFinite(t)) {
      expect(toleranceImportance(x)).toBeCloseTo(0.5 + ((4 - t) * 2.5) / 4, 12);
      expect(toleranceImportance(x)).toBeGreaterThanOrEqual(toleranceImportance(t + 0.5));
    } else expect(toleranceImportance(x)).toBe(1.75);
  });

  // ------------------------------------------------ 2. f5998ae: legacy sample weight ignored, C/T weights derived
  it.each(Array.from({ length: 30 }, (_, i) => i))('axis scores follow C/T severity weights and ignore legacy weight #%i', (i) => {
    const samples = Array.from({ length: int(2, 7) }, () => ({
      certainty: pick([0, 0.5, 1, 1.5, 2, 2.5, 3, NaN, Infinity]),
      tolerance: pick([0, 1, 2, 3, 4, -1, NaN, -Infinity]),
      isSilence: rng() < 0.15,
      weight: pick([0, 1, 999]),
    }));
    const validC = samples.filter((s) => !s.isSilence && Number.isFinite(s.certainty) && Number.isFinite(s.tolerance) && s.certainty >= 0 && s.certainty <= 3);
    let cw = 0, cs = 0, tw = 0, ts = 0;
    for (const s of validC) {
      const wc = (1 + s.tolerance) * (1 + Math.pow(Math.abs(s.certainty - 1.5), 1.5));
      const wt = (1 + s.certainty) * (1 + Math.pow(Math.abs(s.tolerance - 2), 1.5));
      if (Number.isFinite(wc) && wc > 0) { cw += wc; cs += s.certainty * wc; }
      if (Number.isFinite(wt) && wt > 0) { tw += wt; ts += s.tolerance * wt; }
    }
    const expectedC = cw > 0 ? Math.round((cs / cw) * (100 / 3) * 1000) / 1000 : 50;
    const expectedT = tw > 0 ? Math.round((ts / tw) * 25 * 1000) / 1000 : 50;
    const withLegacy = certaintyScore(samples);
    const withTolerance = toleranceScore(samples);
    expect(withLegacy.score, `case ${i}`).toBe(expectedC);
    expect(withTolerance.score, `case ${i}`).toBe(expectedT);
    expect(certaintyScore(samples.map((s) => ({ ...s, weight: 0 }))).score).toBe(withLegacy.score);
    expect(toleranceScore(samples.map((s) => ({ ...s, weight: 0 }))).score).toBe(withTolerance.score);
  });

  // ------------------------------------------------ 3. 3b0ab23: every positive hidden weight counts (no >=50 threshold)
  it.each(Array.from({ length: 20 }, (_, i) => i))('positive hidden weights are all processed, including below 50 #%i', (i) => {
    const pool = [0, 0.001, 0.5, 12.5, 24.9, 25, 49.99, -1, NaN, '25', null] as any[];
    const weights = Array.from({ length: TC_DIMS.length }, () => pick(pool));
    const qDims = Object.fromEntries(TC_DIMS.map((d, j) => [d, weights[j]]));
    const qMap = { q1: { priority_score: 8, priorityscore: 8 } };
    const profile = buildUserProfile(
      [{ questionId: 'q1', answerId: 'a1', certainty: 2, tolerance: 2, isSilence: false } as any],
      qMap as any, { q1: qDims } as any, { a1: Object.fromEntries(TC_DIMS.map((d) => [d, 100])) } as any,
    );
    const expected = TC_DIMS.filter((d, j) => Number.isFinite(Number(weights[j])) && Number(weights[j]) > 0);
    const entry = profile.get('q1');
    expect(entry, `case ${i} weights=${JSON.stringify(weights)}`).toBeDefined();
    expect(entry!.processedDims.map((p) => p.dim), `case ${i}`).toEqual(expected);
    if (expected.length > 0) expect(entry!.processedDims.every((p) => p.dimW > 0 && Number.isFinite(p.dimW))).toBe(true);
  });

  // ------------------------------------------------ 4. 16d6793: NULL stored scoring is N/A and distinct from numeric 0
  it.each(Array.from({ length: 30 }, (_, i) => {
    const axes: Record<string, unknown> = {};
    for (const k of AXIS_KEYS) axes[k] = pick([null, 'N/A', 'n/a', 0, 0, int(1, 100)]);
    return [i, axes] as const;
  }))('NULL scoring survives as NULL and 0 stays a numeric zero #%i', (i, axes) => {
    expect(validateScoring({ answer_id: 'A', axes }, { mode: 'answer' })).toMatchObject({ ok: true });
    const vector = scoringVector(axes);
    for (const k of AXIS_KEYS) {
      const raw = axes[k];
      if (raw === null || (typeof raw === 'string' && raw.trim().toLowerCase() === 'n/a')) expect(vector[k]).toBeNull();
      else expect(vector[k]).toBe(Number(raw));
    }
    const target = AXIS_KEYS[i % AXIS_KEYS.length];
    expect(scoringVector({ ...axes, [target]: 0 })[target]).toBe(0);
    expect(scoringVector({ ...axes, [target]: null })[target]).toBeNull();
    expect(validateScoring({ answer_id: 'A', axes: { ...axes, [target]: i % 2 ? 101 : -1 } }, { mode: 'answer' }).ok).toBe(false);
  });

  // ------------------------------------------------ 5. 551cb5b: multi-select legacy single id, silence, nested drag
  it.each(Array.from({ length: 24 }, (_, i) => [i, shuffle(['A1', 'A2', 'A3']).slice(0, int(0, 3)), pick([0, 0.5, 1, 2, 2.5, 3]), pick([0, 1, 2, 3, 4])] as const))(
    'multi-select: legacy answerId equals one-element answerIds, silence ignores picks, drag is bounded #%i',
    (_i, ids, certainty, tolerance) => {
      const qMap = { q1: { priority_score: 8, priorityscore: 8 } };
      const dimMap = { q1: Object.fromEntries(TC_DIMS.map((d) => [d, d === 'theolconslib' ? 100 : 0])) };
      const answerMap = { A1: { theolconslib: 100 }, A2: { theolconslib: 20 }, A3: { theolconslib: 60 } };
      const denoms: ProfileDenomination[] = [100, 20, 60].map((z, j) => ({
        denomination: { id: `d${j}`, name: `D${j}` },
        perQuestion: { q1: { answered: true, posture: 'affirmed', C: 2, T: 2, splitCount: 1, dimensions: { Theol_Cons_Lib: { values: [z] } } } },
      })) as any;
      const run = (answerIds: string[] | undefined, isSilence = false, legacy = false) => {
        const user = { questionId: 'q1', answerId: answerIds?.[0] ?? '', answerIds: legacy ? undefined : answerIds, certainty, tolerance, isSilence, silenceType: 'other' } as any;
        const profile = buildUserProfile([user], qMap as any, dimMap as any, answerMap as any);
        return Object.fromEntries(scoreDenominations(denoms, profile).map((r) => [r.id, r.matchPercentage]));
      };
      const multi = run(ids);
      for (const a of ids) {
        expect(run([a]), `case ${_i} legacy=${a}`).toEqual(run([a], false, true));
        expect(Number.isFinite(run([a]).d0)).toBe(true);
      }
      if (ids.length > 0) {
        for (const d of ['d0', 'd1', 'd2']) {
          const singles = ids.map((a) => run([a])[d]);
          expect(multi[d], `case ${_i} drag ${d}`).toBeGreaterThanOrEqual(Math.min(...singles) - 1e-9);
          expect(multi[d], `case ${_i} drag ${d}`).toBeLessThanOrEqual(Math.max(...singles) + 1e-9);
        }
      }
      expect(run(ids, true)).toEqual(run([], true));
      const scores = Array.from({ length: int(1, 6) }, () => rng() * 100);
      const f = rng();
      const best = Math.max(...scores);
      const mean = scores.reduce((s, n) => s + n, 0) / scores.length;
      expect(applySplitDrag(scores, 0)!.score).toBeCloseTo(best, 9);
      expect(applySplitDrag(scores, 1)!.score).toBeCloseTo(mean, 9);
      const drag = applySplitDrag(scores, f)!.score;
      expect(drag).toBeGreaterThanOrEqual(Math.min(mean, best) - 1e-9);
      expect(drag).toBeLessThanOrEqual(Math.max(mean, best) + 1e-9);
      expect(applySplitDrag(scores, -5)!.score).toBeCloseTo(best, 9);
      expect(applySplitDrag(scores, 9)!.score).toBeCloseTo(mean, 9);
      const sf = schismFactor(certainty, tolerance, ids.length);
      expect(sf).toBeGreaterThanOrEqual(0);
      expect(sf).toBeLessThanOrEqual(1);
    },
  );

  // ------------------------------------------------ 6. ea9bd50 / ef34467 / scoring-calibration-audit.md: power curve
  it.each([-100, -1, 0, 0.5, 12.5, 25, 49.9, 50, 70, 85, 99.5, 100, 150, 1e6, NaN, Infinity, -Infinity].map((r, i) => [i, r] as const))(
    'calibration power curve is clamped, monotone and keeps 0/100 endpoints #%i',
    (_i, raw) => {
      const cal = calibrateMatchPercentage(raw);
      if (Number.isFinite(raw)) {
        const clamped = Math.min(100, Math.max(0, raw));
        expect(cal).toBeCloseTo(100 * Math.pow(clamped / 100, SCORE_CALIBRATION_EXPONENT), 9);
        expect(cal).toBeGreaterThanOrEqual(0);
        expect(cal).toBeLessThanOrEqual(100);
      } else if (raw === Infinity) expect(cal).toBe(100);
      else if (raw === -Infinity) expect(cal).toBe(0);
      else expect(cal).toBeNaN();
    },
  );
  // ea9bd50 / scoring-calibration-audit.md: calibration power curve.
  it('calibration is monotone across the raw range', () => {
    let prev = -1;
    for (let raw = -10; raw <= 110; raw += 0.37) {
      const cal = calibrateMatchPercentage(raw);
      expect(cal).toBeGreaterThanOrEqual(prev);
      prev = cal;
    }
    expect(calibrateMatchPercentage(0)).toBe(0);
    expect(calibrateMatchPercentage(100)).toBe(100);
    expect(calibrateMatchPercentage(50)).toBeCloseTo(50 ** 2.1 / 100 ** 1.1, 9);
  });

  // ------------------------------------------------ 7. 8030fbe: selected option ids survive re-seed / legacy text fallback
  it.each(Array.from({ length: 24 }, (_, i) => {
    const options = [
      { id: 'O1', answer_text: 'Grace' },
      { id: 'O2', answer_text: 'Grace Alone' },
      { id: 'O3', answer_text: 'Grace Alone Completely' },
      { id: 'O4', answer_text: 'Faith' },
    ];
    const chosen = shuffle(options).slice(0, int(1, 4));
    return [i, chosen, pick(['', ', ', '; ']), options] as const;
  }))('selectedOptionIds round-trips stored ids, legacy single ids and joined text #%i', (_i, chosen, sep, options) => {
    const ids = chosen.map((o) => o.id);
    const text = chosen.map((o) => o.answer_text).join(sep);
    expect(selectedOptionIds({ answer_text: text }, options)).toEqual(ids);
    const segments = splitMultiSelect(text, options.map((o) => o.answer_text));
    if (chosen.length > 1) expect(segments).toEqual(chosen.map((o) => o.answer_text));
    else expect(segments).toBeNull();
    const stored = JSON.stringify([...ids, ids[0], 'UNKNOWN']);
    expect(selectedOptionIds({ answer_option_ids: stored, answer_text: 'Faith' }, options)).toEqual(ids);
    // An array with only unknown ids falls through to legacy text resolution.
    expect(selectedOptionIds({ answer_option_ids: JSON.stringify(['UNKNOWN']), answer_text: text }, options)).toEqual(ids);
    expect(selectedOptionIds({ answer_option_ids: 'not-json', answer_option_id: ids[0] }, options)).toEqual([ids[0]]);
  });

  // ------------------------------------------------ 8. ea9bd50 / scoring-calibration-audit.md: familyMatches averages calibrated members
  const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
  const insertRow = (table: string, values: Record<string, string | number>) => {
    const cols = Object.keys(values);
    const lits = cols.map((c) => (typeof values[c] === 'number' ? String(values[c]) : `'${String(values[c]).replace(/'/g, "''")}'`));
    return `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${lits.join(', ')});`;
  };
  const axisValues = (t: number) => Object.fromEntries(AXIS_KEYS.map((k) => [k.toLowerCase(), k === 'theol_cons_lib' ? t : 0]));
  const profile = (id: string, family: string, z: number): ProfileDenomination => ({
    denomination: { id, name: id, family },
    perQuestion: { Q1: { answered: true, posture: 'affirmed', C: 2, T: 2, splitCount: 1, dimensions: { Theol_Cons_Lib: { values: [z] } } } },
  });
  beforeAll(async () => {
    await env.THEOCOMPASS_CACHE.put('denomination_profiles', JSON.stringify({
      denominations: { D1: profile('D1', 'FamA', 100), D2: profile('D2', 'FamA', 20), D3: profile('D3', 'FamB', 55) },
      families: {},
    }));
    await env.DB.batch([
      env.DB.prepare(insertRow('app_meta', { key: 'dataset_version', value: 'historical-dataset' })),
      env.DB.prepare(insertRow('questions', { id: 'Q1', category_code: 'TST', priority_score: 8, full_text: 'Historical question', include_quick: 1, display_order_quick: 1, include_standard: 1, display_order_standard: 1, include_deep: 1, display_order_deep: 1 })),
      env.DB.prepare(insertRow('answer_options', { id: 'A1', question_id: 'Q1', answer_text: 'One', theological_label: 'One', description: 'One.' })),
      env.DB.prepare(insertRow('answer_options', { id: 'A2', question_id: 'Q1', answer_text: 'Two', theological_label: 'Two', description: 'Two.' })),
      env.DB.prepare(insertRow('hidden_dimensions', { question_id: 'Q1', ...axisValues(100) })),
      env.DB.prepare(insertRow('answer_scoring', { answer_id: 'A1', ...axisValues(100) })),
      env.DB.prepare(insertRow('answer_scoring', { answer_id: 'A2', ...axisValues(20) })),
    ]);
  });
  const calculate = async (payload: unknown) => {
    const ctx = createExecutionContext();
    const req = new IncomingRequest('https://example.com/api/calculate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const res = await worker.fetch(req, env, ctx);
    await waitOnExecutionContext(ctx);
    return { status: res.status, body: await res.json() as any };
  };
  // ea9bd50 / scoring-calibration-audit.md: familyMatches averages calibrated members, never re-calibrates.
  it.each(['A1', 'A2', ''].flatMap((answerId) => [0, 1, 2, 3, 4].map((tolerance) => [answerId, tolerance] as const)))(
    'familyMatches averages already-calibrated member matches, never re-calibrates them (%s, T=%i)',
    async (answerId, tolerance) => {
      const { status, body } = await calculate({ Q1: { questionId: 'Q1', answerId, certainty: 2, tolerance, isSilence: false } });
      expect(status).toBe(200);
      const byId = new Map<string, number>((body.matches as Array<{ id: string; matchPercentage: number }>).map((m) => [m.id, m.matchPercentage]));
      const families = body.familyMatches as Array<{ family: string; matchPercentage: number; allDenominations: Array<{ matchPercentage: number }> }>;
      for (const f of families) {
        const members = f.allDenominations.map((m) => m.matchPercentage);
        expect(f.matchPercentage, `family ${f.family}`).toBe(Number((members.reduce((s, n) => s + n, 0) / members.length).toFixed(2)));
        expect(f.matchPercentage).toBeGreaterThanOrEqual(Math.min(...members) - 1e-9);
        expect(f.matchPercentage).toBeLessThanOrEqual(Math.max(...members) + 1e-9);
      }
      const famA = families.find((f) => f.family === 'FamA')!;
      expect(famA.matchPercentage).toBe(Number(((byId.get('D1')! + byId.get('D2')!) / 2).toFixed(2)));
      const famB = families.find((f) => f.family === 'FamB')!;
      expect(famB.matchPercentage).toBe(byId.get('D3')!);
      const d3 = byId.get('D3')!;
      if (d3 > 0 && d3 < 100) expect(famB.matchPercentage).not.toBe(Number(calibrateMatchPercentage(d3).toFixed(2)));
    },
  );

  // ------------------------------------------------ 9. 7f0a414: admin gate fails closed when ADMIN_CODE is unset
  it.each([
    ['GET', '/api/admin/denominations'],
    ['GET', '/api/admin/questions'],
    ['GET', '/api/admin/denominations/matrix'],
    ['POST', '/api/admin/denominations/D1/import'],
    ['POST', '/api/admin/source-refs/bulk'],
  ] as const)('unconfigured deployed admin API fails closed: %s %s', async (method, path) => {
    const adminEnv = { ...env } as Record<string, unknown>;
    delete adminEnv.ADMIN_CODE;
    const ctx = createExecutionContext();
    const req = new IncomingRequest(`https://example.com${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Admin-Code': 'any-code' },
      body: method === 'POST' ? '{}' : undefined,
    });
    const res = await worker.fetch(req, adminEnv as typeof env, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ ok: false, code: 'admin_code_unset' });
  });

  // ------------------------------------------------ 10. 8802e0a: D1 daily quota detection and response bounds
  it.each(Array.from({ length: 24 }, (_, i) => {
    const scope = (i % 2 ? 'write' : 'read') as 'read' | 'write';
    const depth = int(0, 4);
    const phrase = `dAiLy RoW ${scope === 'read' ? 'ReAd' : 'WrItE'} LiMiT rEaChEd`;
    let error: unknown = { message: `D1_ERROR: ${phrase}` };
    for (let d = 0; d < depth; d++) error = { message: pick(['request failed', '', 'outer wrapper']), cause: error };
    return [i, scope, error, new Date(Date.UTC(2026, int(0, 11), int(1, 28), int(0, 23), int(0, 59), int(0, 59), int(0, 999)))] as const;
  }))('D1 quota scope is found through nested causes and response is bounded #%i', async (_i, scope, error, now) => {
    expect(d1QuotaScope(error)).toBe(scope);
    expect(d1QuotaScope('D1_ERROR: unrelated failure')).toBeNull();
    expect(d1QuotaScope({ message: 'unrelated', cause: { message: `x daily row read limit y` } })).toBe('read');
    const res = d1QuotaResponse(scope, { 'Access-Control-Allow-Origin': '*' }, now);
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = await res.json() as any;
    const resetAt = nextUtcMidnight(now);
    expect(body).toMatchObject({ code: 'D1_LIMIT_REACHED', scope, resetAt: resetAt.toISOString() });
    expect(res.headers.get('Retry-After')).toBe(String(secondsUntil(resetAt, now)));
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThanOrEqual(60);
    expect(Number(res.headers.get('Retry-After'))).toBeLessThanOrEqual(86400);
  });
  // 8802e0a: reset time must always advance to the next UTC day.
  it.each([
    new Date(Date.UTC(2026, 11, 31, 23, 59, 59, 500)),
    new Date(Date.UTC(2028, 1, 29, 23, 30, 0, 0)),
    new Date(Date.UTC(2026, 0, 1, 0, 0, 0, 0)),
  ])('nextUtcMidnight resets at the next UTC day even across year/leap boundaries: %s', (now) => {
    const reset = nextUtcMidnight(now);
    expect(reset.getTime()).toBeGreaterThan(now.getTime());
    expect(reset.getUTCHours()).toBe(0);
    expect(reset.getUTCMinutes()).toBe(0);
    expect(reset.getUTCSeconds()).toBe(0);
    expect(reset.getUTCMilliseconds()).toBe(0);
    expect(reset.getTime() - now.getTime()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
    expect(secondsUntil(reset, now)).toBeGreaterThanOrEqual(60);
  });
});
