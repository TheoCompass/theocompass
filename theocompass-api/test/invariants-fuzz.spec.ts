/** Pass 1 — implicit scoring invariants; each property gets >= 2,000 seeded cases. */
import { describe, it, expect, beforeAll } from 'vitest';
import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import worker from '../src/index';
import { TC_DIMS, DIM_TO_CACHE_KEY, buildUserProfile, scoreDenominations, type ProfileDenomination, type CalculatedRow } from '../src/calculate-engine';
import { resolveAnswerIds, scoredViewIds, schismFactor, applySplitDrag, MAX_SELECTIONS_PER_QUESTION } from '../src/split-scores';
import { toleranceImportance, certaintyImportance, certaintyScore, toleranceScore, AXIS_FALLBACK } from '../../shared/rules/axis-scores.js';
import { AXIS_KEYS, validateScoring, scoringVector, isAxisNA } from '../../shared/rules/scoring.js';
import { filledAxisCount, isScoringFilled } from '../../shared/rules/questions.js';
import { calibrateMatchPercentage } from '../../shared/rules/match-calibration.js';
// ---------------------------------------------------------------- deterministic rng
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(0x7e0c0a55);
const int = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)];
function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = int(0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
// ---------------------------------------------------------------- payload generator
const VALID_C = [0, 0.5, 1, 1.5, 2, 2.5, 3];
const VALID_T = [0, 1, 2, 3, 4];
const EDGE_BAD = [0, 1, 2, 3, 4, 0.5, 100, -1, -100, 1e6, 1e101, 1e154, 1e200, 1e308, -1e308, NaN, Infinity, -Infinity, '2', 'x', null, undefined, true];
const BAD_WEIGHT = [0, 0.5, 1, 25, 50, 100, '40', -5, 1e101, 1e308, NaN, Infinity, null, undefined];
function makeCase(invalid: boolean) {
  const nQ = int(1, 3);
  const qids = Array.from({ length: nQ }, (_, i) => `q${i}`);
  const nunits = int(0, 3);
  const answers = Array.from({ length: nunits }, (_, i) => `a${i}`);
  const priorities = [0, 0.5, 1, 2.5, 5, 7.5, 10, 100, ...(invalid ? [1e6, 1e101, 1e308, -10, NaN, null, '8'] : [])];
  const qMap: Record<string, CalculatedRow> = {};
  const dimMap: Record<string, CalculatedRow> = {};
  const answerMap: Record<string, CalculatedRow> = { a_missing: { theolconslib: 111 } };
  for (const qid of qids) {
    qMap[qid] = { id: qid, priority_score: pick(priorities), priorityscore: pick(priorities) };
    const qDims: CalculatedRow = {};
    for (const d of TC_DIMS) qDims[d] = invalid ? pick(BAD_WEIGHT) : pick([0, 0.5, 1, 25, 50, 100]);
    dimMap[qid] = qDims;
  }
  for (const aid of answers) {
    const row: CalculatedRow = {};
    for (const d of TC_DIMS) row[d] = invalid ? pick([0, 25, 50, 100, NaN, Infinity, -20, null]) : pick([0, 25, 50, 100]);
    answerMap[aid] = row;
  }
  const userAnswers = shuffle(qids).slice(0, int(1, nQ)).map((qid) => {
    const isSilence = rng() < 0.2;
    const answerIds = Array.from({ length: int(0, 3) }, () => (rng() < 0.15 ? '' : pick([...answers, ...(answers.length ? [] : ['a0'])])));
    const answerId = pick([...(answers.length ? answers : ['a0']), '', 'a_missing']);
    return {
      questionId: qid,
      answerId,
      answerIds: rng() < 0.7 ? answerIds : undefined,
      certainty: invalid ? pick(EDGE_BAD) : pick(VALID_C),
      tolerance: invalid ? pick(EDGE_BAD) : pick(VALID_T),
      isSilence,
      silenceType: isSilence ? pick(['apathetic', 'hostile', 'other', undefined]) : undefined,
    } as any;
  });
  const postures = ['affirmed', 'affirmed', 'hostile', 'apathetic', 'weird', undefined];
  const denoms: ProfileDenomination[] = Array.from({ length: int(2, 4) }, (_, di) => {
    const perQuestion: Record<string, any> = {};
    for (const qid of qids) {
      const allNa = di === 0 && rng() < 0.5;
      const dimensions: Record<string, { values: (number | null | undefined)[] }> = {};
      for (const d of TC_DIMS) {
        dimensions[DIM_TO_CACHE_KEY[d]] = {
          values: Array.from({ length: 4 }, () => (allNa || rng() < 0.25 ? null : invalid ? pick([0, 50, 100, -10, 150, NaN, Infinity]) : pick([0, 50, 100]))),
        };
      }
      perQuestion[qid] = {
        answered: rng() < 0.8,
        posture: pick(postures),
        C: invalid ? pick(EDGE_BAD) : pick(VALID_C),
        T: invalid ? pick(EDGE_BAD) : pick(VALID_T),
        splitCount: int(1, 3),
        dimensions,
      };
    }
    return { denomination: { id: `d${di}`, name: `Denom ${di}`, family: di % 2 ? 'F1' : 'F2' }, perQuestion };
  });
  const run = () => {
    const profile = buildUserProfile(userAnswers, qMap, dimMap, answerMap);
    return scoreDenominations(denoms, profile);
  };
  return { userAnswers, qMap, dimMap, answerMap, answerIds: answers, denoms, run };
}
// ---------------------------------------------------------------- worker fixture (familyMatches)
const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const AXIS_COLUMNS = AXIS_KEYS.map((k) => k.toLowerCase());
function insertRow(table: string, values: Record<string, string | number>): string {
  const cols = Object.keys(values);
  const lits = cols.map((c) => (typeof values[c] === 'number' ? String(values[c]) : `'${String(values[c]).replace(/'/g, "''")}'`));
  return `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${lits.join(', ')});`;
}
function axisValues(t: number): Record<string, number> {
  return Object.fromEntries(AXIS_COLUMNS.map((c) => [c, c === 'theol_cons_lib' ? t : 0]));
}
function profile(id: string, family: string, z: number | null): ProfileDenomination {
  return {
    denomination: { id, name: id, family },
    perQuestion: { Q1: { answered: z !== null, posture: z !== null ? 'affirmed' : 'apathetic', C: 2, T: 2, splitCount: 1, dimensions: { Theol_Cons_Lib: { values: [z] } } } },
  };
}
async function apiCalculate(payload: unknown): Promise<{ status: number; body: any }> {
  const ctx = createExecutionContext();
  const req = new IncomingRequest('https://example.com/api/calculate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const response = await worker.fetch(req, env, ctx);
  await waitOnExecutionContext(ctx);
  return { status: response.status, body: await response.json() };
}
beforeAll(async () => {
  const profilePayload = {
    denominations: { D1: profile('D1', 'FamA', 100), D2: profile('D2', 'FamA', 20), D3: profile('D3', 'FamB', 55), D4: profile('D4', 'Unknown', 10), D5: profile('D5', 'FamC', null) },
    families: {},
  };
  await env.THEOCOMPASS_CACHE.put('denomination_profiles', JSON.stringify(profilePayload));
  await env.DB.batch([
    env.DB.prepare(insertRow('app_meta', { key: 'dataset_version', value: 'fuzz-dataset' })),
    env.DB.prepare(insertRow('questions', {
      id: 'Q1', category_code: 'TST', priority_score: 8, full_text: 'Fuzz question',
      include_quick: 1, display_order_quick: 1, include_standard: 1, display_order_standard: 1,
      include_deep: 1, display_order_deep: 1,
    })),
    env.DB.prepare(insertRow('answer_options', { id: 'A1', question_id: 'Q1', answer_text: 'One', theological_label: 'One', description: 'One.' })),
    env.DB.prepare(insertRow('answer_options', { id: 'A2', question_id: 'Q1', answer_text: 'Two', theological_label: 'Two', description: 'Two.' })),
    env.DB.prepare(insertRow('hidden_dimensions', { question_id: 'Q1', ...axisValues(100) })),
    env.DB.prepare(insertRow('answer_scoring', { answer_id: 'A1', ...axisValues(100) })),
    env.DB.prepare(insertRow('answer_scoring', { answer_id: 'A2', ...axisValues(20) })),
  ]);
});
const CASES = 2000;
describe('implicit scoring invariants (seeded fuzz)', () => {
  it(`engine matches are finite, bounded [0,100], complete and sorted under ${CASES + 500} invalid-number payloads`, () => {
    for (let i = 0; i < CASES + 500; i++) {
      const c = makeCase(true);
      const results = c.run();
      const witness = JSON.stringify({ i, answers: c.userAnswers, denoms: c.denoms }).slice(0, 700);
      expect(results.map((r) => r.id).sort(), witness).toEqual(c.denoms.map((d) => d.denomination.id).sort());
      for (const r of results) {
        expect(Number.isFinite(r.matchPercentage), `${witness} => ${r.id}:${r.matchPercentage}`).toBe(true);
        expect(r.matchPercentage, witness).toBeGreaterThanOrEqual(0);
        expect(r.matchPercentage, witness).toBeLessThanOrEqual(100);
      }
      for (let j = 1; j < results.length; j++) {
        expect(results[j - 1].matchPercentage, witness).toBeGreaterThanOrEqual(results[j].matchPercentage);
      }
    }
  }, 60000);
  it(`permutation invariance of answer map order, question order and answerIds order (${CASES} payloads)`, () => {
    for (let i = 0; i < CASES; i++) {
      const c = makeCase(false);
      const base = new Map(c.run().map((r) => [r.id, r.matchPercentage]));
      const reversedAnswers = [...c.userAnswers].reverse();
      const permuted = reversedAnswers.map((a) => ({ ...a, answerIds: a.answerIds ? shuffle(a.answerIds) : a.answerIds }));
      const identity = buildUserProfile(permuted as any, c.qMap, c.dimMap, c.answerMap);
      const permResults = scoreDenominations([...c.denoms].reverse(), identity);
      for (const r of permResults) expect(r.matchPercentage, `case ${i}`).toBe(base.get(r.id));
      // Reordering object keys of the answer map is the same payload to Object.values().
      const reordered = Object.fromEntries(shuffle(Object.entries(permuted)).map(([k, v]) => [k, v]));
      const again = scoreDenominations(c.denoms, buildUserProfile(Object.values(reordered) as any, c.qMap, c.dimMap, c.answerMap));
      for (const r of again) expect(r.matchPercentage, `case ${i}`).toBe(base.get(r.id));
    }
  }, 60000);
  it(`NULL vs 0 isolation in rules and scoring (${CASES} randomized axis vectors)`, () => {
    for (let i = 0; i < CASES; i++) {
      const axes: Record<string, unknown> = {};
      for (const k of AXIS_KEYS) {
        const r = rng();
        axes[k] = r < 0.25 ? null : r < 0.35 ? 'N/A' : r < 0.45 ? 'n/a' : r < 0.7 ? 0 : int(1, 100);
      }
      const row = { answer_id: 'A', axes } as any;
      expect(validateScoring(row, { mode: 'answer' }).ok).toBe(true);
      const vector = scoringVector(axes);
      for (const k of AXIS_KEYS) {
        if (axes[k] === null || String(axes[k]).toLowerCase() === 'n/a') expect(vector[k]).toBeNull();
        else expect(vector[k]).toBe(Number(axes[k]));
      }
      expect(isScoringFilled(axes)).toBe(true);
      expect(filledAxisCount(axes)).toBe(AXIS_KEYS.length);
      // Changing a stored N/A to a numeric 0 must be observable: NULL is not 0.
      const target = pick(AXIS_KEYS);
      const zeroed = { ...axes, [target]: 0 };
      expect(scoringVector(zeroed)[target]).toBe(0);
      expect(isAxisNA(null)).toBe(true);
      expect(isAxisNA(0)).toBe(false);
    }
  }, 30000);
  it(`NULL and 0 denomination axes are distinct in engine scoring (${CASES} payloads)`, () => {
    for (let i = 0; i < CASES; i++) {
      const qid = 'q';
      const dim = pick(TC_DIMS);
      const zB = int(1, 99);
      const qMap = { [qid]: { id: qid, priority_score: pick([4.82, 5, 8, 10]) } };
      const qDims: CalculatedRow = Object.fromEntries(TC_DIMS.map((d) => [d, d === dim ? 100 : 0]));
      const dimMap = { [qid]: qDims };
      const answerMap = { A: Object.fromEntries(TC_DIMS.map((d) => [d, d === dim ? 100 : 50])) };
      const mk = (value: number | null): ProfileDenomination => ({
        denomination: { id: `d-${value}`, family: 'F' },
        perQuestion: { [qid]: { answered: true, posture: 'affirmed', C: 2, T: 2, splitCount: 1, dimensions: { [DIM_TO_CACHE_KEY[dim]]: { values: [value] } } } },
      });
      const user = [{ questionId: qid, answerId: 'A', certainty: pick(VALID_C), tolerance: pick(VALID_T), isSilence: false }] as any;
      const profile = buildUserProfile(user, qMap as any, dimMap as any, answerMap as any);
      const withNull = scoreDenominations([mk(null)], profile)[0].matchPercentage;
      const withZero = scoreDenominations([mk(0)], profile)[0].matchPercentage;
      const withZB = scoreDenominations([mk(zB)], profile)[0].matchPercentage;
      // A NULL axis must behave exactly like the neutral 50 axis, not like 0.
      const neutral = scoreDenominations([mk(50)], profile)[0].matchPercentage;
      expect(withNull, `case ${i}`).toBe(neutral);
      expect(withNull).not.toBe(withZero);
      expect(withZB).toBeGreaterThanOrEqual(0);
    }
  }, 60000);
  it(`every positive hidden weight counts, never a >=50 threshold (${CASES} weight vectors)`, () => {
    for (let i = 0; i < CASES; i++) {
      const qid = 'q';
      const weights = Array.from({ length: TC_DIMS.length }, () => pick([0, null, undefined, -5, NaN, 0.001, 0.5, 1, 12.5, 24.9, 25, 49, 49.99, 50, 99.9, 100, '0.01', '25']));
      if (rng() < 0.1) weights.fill(0);
      const qDims: CalculatedRow = Object.fromEntries(TC_DIMS.map((d, j) => [d, weights[j]]));
      const priority = pick([0.5, 1, 2.5, 4.82, 5, 10, 100]);
      const expected = TC_DIMS.filter((_, j) => {
        const n = Number(weights[j]);
        return !Number.isNaN(n) && n > 0;
      });
      const user = [{ questionId: qid, answerId: 'A', certainty: pick(VALID_C), tolerance: pick(VALID_T), isSilence: false }] as any;
      const profile = buildUserProfile(user, { [qid]: { priority_score: priority } } as any, { [qid]: qDims } as any, {});
      if (expected.length === 0) expect(profile.has(qid)).toBe(false);
      else expect(profile.get(qid)!.processedDims.map((d) => d.dim).sort(), `case ${i}`).toEqual([...expected].sort());
    }
  }, 30000);
  it(`multi-select canonicalization and Schism Drag properties (${CASES} payloads)`, () => {
    const pool = Array.from({ length: int(4, 12) }, (_, i) => `a${i}`);
    for (let i = 0; i < CASES; i++) {
      const refs = Array.from({ length: int(0, 12) }, () => pick([...pool, '', ' ', 'skipped', null, 42 as any]));
      const raw = refs.filter((x): x is string => typeof x === 'string');
      const user = {
        questionId: 'q',
        answerId: refs[0] ?? '',
        answerIds: rng() < 0.8 ? refs : undefined,
        certainty: pick(VALID_C),
        tolerance: pick(VALID_T),
        isSilence: rng() < 0.2,
        silenceType: pick(['apathetic', 'hostile']),
      } as any;
      const resolved = resolveAnswerIds(user);
      const view = scoredViewIds(user);
      const effective = Array.isArray(user.answerIds) && user.answerIds.length ? user.answerIds : [user.answerId ?? ''];
      const canonical = [...new Set(effective.filter((x: unknown) => typeof x === 'string').map((x: string) => x.trim()).filter((x: string) => x && x !== 'skipped'))].slice(0, MAX_SELECTIONS_PER_QUESTION);
      if (user.isSilence) {
        expect(resolved).toEqual([]);
        expect(view).toEqual(['']);
      } else {
        expect(resolved).toEqual(canonical.length ? canonical : ['']);
        expect(resolved).toEqual(view);
        expect(resolved.length).toBeLessThanOrEqual(MAX_SELECTIONS_PER_QUESTION);
        expect(new Set(resolved).size).toBe(resolved.length);
        for (const id of resolved) if (id !== '') expect(id.trim()).not.toBe('');
      }
      // Answer key order cannot change the canonical selection set before the cap applies.
      if (effective.length <= MAX_SELECTIONS_PER_QUESTION) expect([...resolveAnswerIds({ ...user, answerIds: shuffle(effective) })].sort()).toEqual([...resolved].sort());
      else expect(resolveAnswerIds({ ...user, answerIds: shuffle(effective) }).length).toBeLessThanOrEqual(MAX_SELECTIONS_PER_QUESTION);
      if (!user.isSilence) {
        for (const a of shuffle(raw)) {
          expect(resolveAnswerIds({ ...user, answerId: a, answerIds: undefined })).toEqual(
            resolveAnswerIds({ ...user, answerId: a, answerIds: [a] })
          );
        }
      }
      // Drag interpolation: f=0 -> max, f=1 -> mean, between min and max, monotone in f.
      const scores = Array.from({ length: int(1, 8) }, () => (rng() < 0.15 ? pick([NaN, Infinity, -Infinity]) : rng() * 100));
      const finite = scores.filter(Number.isFinite);
      const f = rng();
      const drag = applySplitDrag(scores, f);
      if (finite.length === 0) expect(drag).toBeNull();
      else {
        const best = Math.max(...finite);
        const mean = finite.reduce((s, n) => s + n, 0) / finite.length;
        expect(drag).not.toBeNull();
        expect(drag!.score).toBeGreaterThanOrEqual(mean - 1e-9);
        expect(drag!.score).toBeLessThanOrEqual(best + 1e-9);
        expect(applySplitDrag(scores, 0)!.score).toBeCloseTo(best, 9);
        expect(applySplitDrag(scores, 1)!.score).toBeCloseTo(mean, 9);
        expect(applySplitDrag(scores, f)!.score).toBeGreaterThanOrEqual(applySplitDrag(scores, Math.min(1, f + 0.01))!.score - 1e-9);
        expect(applySplitDrag(scores, -5)!.score).toBeCloseTo(best, 9);
        expect(applySplitDrag(scores, 9)!.score).toBeCloseTo(mean, 9);
      }
      const sf = schismFactor(pick([...VALID_C, 100, -3, NaN, Infinity]), pick([...VALID_T, 100, -3, NaN, Infinity]), int(0, 10));
      expect(Number.isFinite(sf)).toBe(true);
      expect(sf).toBeGreaterThanOrEqual(0);
      expect(sf).toBeLessThanOrEqual(1);
      if (rng() < 0.3) expect(schismFactor(3, 0, pick([0, 1, -4, NaN, Infinity]))).toBe(0);
    }
  }, 30000);
  it(`axis scores are finite and in [0,100] on their domain; weights are monotone (${CASES + 500} profiles)`, () => {
    for (let i = 0; i < CASES + 500; i++) {
      const samples = Array.from({ length: int(0, 8) }, () => {
        const isSilence = rng() < 0.15;
        return {
          isSilence,
          certainty: rng() < 0.1 ? pick([null, undefined, 'x', NaN, Infinity, -Infinity]) : pick(VALID_C),
          tolerance: rng() < 0.1 ? pick([null, undefined, 'x', NaN, Infinity, -Infinity]) : pick(VALID_T),
        } as any;
      });
      const cRes = certaintyScore(samples);
      const tRes = toleranceScore(samples);
      expect(Number.isFinite(cRes.score)).toBe(true);
      expect(Number.isFinite(tRes.score)).toBe(true);
      expect(cRes.score).toBeGreaterThanOrEqual(0);
      expect(cRes.score).toBeLessThanOrEqual(100);
      expect(tRes.score).toBeGreaterThanOrEqual(0);
      expect(tRes.score).toBeLessThanOrEqual(100);
      if (samples.every((s) => !s || s.isSilence)) {
        expect(cRes.score).toBe(AXIS_FALLBACK);
        expect(tRes.score).toBe(AXIS_FALLBACK);
      }
      const c1 = pick(VALID_C);
      const c2 = pick(VALID_C);
      const loC = Math.min(c1, c2);
      const hiC = Math.max(c1, c2);
      expect(certaintyImportance(loC)).toBeLessThanOrEqual(certaintyImportance(hiC));
      const t1 = pick(VALID_T);
      const t2 = pick(VALID_T);
      expect(toleranceImportance(Math.min(t1, t2))).toBeGreaterThanOrEqual(toleranceImportance(Math.max(t1, t2)));
    }
    // Explicit 0 and 100 endpoints of the certainty/tolerance construct.
    const allMax = Array.from({ length: 4 }, () => ({ certainty: 3, tolerance: 4, isSilence: false }));
    expect(certaintyScore(allMax).score).toBe(100);
    expect(toleranceScore(allMax).score).toBe(100);
    const allMin = Array.from({ length: 4 }, () => ({ certainty: 0, tolerance: 0, isSilence: false }));
    expect(certaintyScore(allMin).score).toBe(0);
    expect(toleranceScore(allMin).score).toBe(0);
    expect(certaintyScore([]).score).toBeGreaterThanOrEqual(0);
  }, 30000);
  it(`validateScoring / filledAxisCount preserve schema invariants (${CASES} records)`, () => {
    const axisValuesPool = [null, 'N/A', 'n/a', '', ' ', 0, 100, 50.5, '42', -1, 101, NaN, Infinity, -Infinity, 'abc', undefined, true];
    for (let i = 0; i < CASES; i++) {
      const axes: Record<string, unknown> = {};
      let valid = true;
      let filled = 0;
      for (const k of AXIS_KEYS) {
        const v = pick(axisValuesPool);
        axes[k] = v;
        const na = v === null || (typeof v === 'string' && /^n\/a$/i.test(v.trim()));
        const txt = String(v ?? '').trim();
        const num = Number(txt);
        const numericOk = txt !== '' && Number.isFinite(num) && num >= 0 && num <= 100;
        if (na || (txt !== '' && Number.isFinite(num))) filled += 1;
        if (!na && !numericOk) valid = false;
      }
      const result = validateScoring({ answer_id: 'A1', axes }, { mode: 'answer' });
      expect(result.ok, `case ${i} ${JSON.stringify(axes)}`).toBe(valid);
      expect(filledAxisCount(axes)).toBe(filled);
      expect(isScoringFilled(axes)).toBe(filled === AXIS_KEYS.length);
    }
  }, 30000);
  it(`calibration is monotone, clamped and idempotent at endpoints (${CASES} raw scores)`, () => {
    const raws = Array.from({ length: CASES }, () => pick([...Array.from({ length: 101 }, (_, i) => i + int(-5, 5) / 10), -100, 0, 50, 100, 1e6, NaN, Infinity, -Infinity]));
    for (const raw of raws) {
      const cal = calibrateMatchPercentage(raw);
      if (Number.isFinite(raw)) {
        expect(cal).toBeGreaterThanOrEqual(0);
        expect(cal).toBeLessThanOrEqual(100);
        expect(Number.isFinite(cal)).toBe(true);
      } else if (raw === Infinity) expect(cal).toBe(100);
      else if (raw === -Infinity) expect(cal).toBe(0);
      else if (raw === NaN || Number.isNaN(raw)) expect(Number.isNaN(cal)).toBe(true);
    }
    let prev = -Infinity;
    for (let raw = -5; raw <= 105; raw += 0.17) {
      const cal = calibrateMatchPercentage(raw);
      expect(cal).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = cal;
    }
    expect(calibrateMatchPercentage(0)).toBe(0);
    expect(calibrateMatchPercentage(100)).toBe(100);
    expect(calibrateMatchPercentage(50)).toBeLessThan(50);
  }, 30000);
  it(`/api/calculate familyMatches are finite, bounded, member averages, never double-calibrated (${CASES} payloads)`, async () => {
    const CERT = [0, 0.5, 1, 2, 3, 100, -1, NaN, null, 'x'];
    const TOL = [0, 1, 2, 3, 4, 100, -1, Infinity, undefined, 'x'];
    for (let i = 0; i < CASES; i++) {
      const isSilence = rng() < 0.2;
      const answerId = pick(['A1', 'A2', '', 'bogus']);
      const payload = {
        Q1: {
          questionId: 'Q1',
          answerId,
          answerIds: rng() < 0.5 ? shuffle([answerId, pick(['A1', 'A2', '', 'skipped'])]) : undefined,
          certainty: pick(CERT),
          tolerance: pick(TOL),
          isSilence,
          silenceType: isSilence ? pick(['apathetic', 'hostile']) : undefined,
        },
      };
      const { status, body } = await apiCalculate(payload);
      expect(status, `case ${i} ${JSON.stringify(body)}`).toBe(200);
      const matches = body.matches as Array<{ id: string; family: string; matchPercentage: number }>;
      expect(matches.length).toBe(5);
      const byId = new Map(matches.map((m) => [m.id, m]));
      for (const m of matches) {
        expect(Number.isFinite(m.matchPercentage), `case ${i} ${m.id}:${m.matchPercentage}`).toBe(true);
        expect(m.matchPercentage).toBeGreaterThanOrEqual(0);
        expect(m.matchPercentage).toBeLessThanOrEqual(100);
      }
      const familyMatches = body.familyMatches as Array<{ family: string; matchPercentage: number; allDenominations: Array<{ matchPercentage: number }> }>;
      expect(familyMatches.map((f) => f.family).sort()).toEqual(['FamA', 'FamB', 'FamC']);
      for (const f of familyMatches) {
        const memberScores = f.allDenominations.map((m) => m.matchPercentage);
        const expected = Number((memberScores.reduce((s, n) => s + n, 0) / memberScores.length).toFixed(2));
        expect(f.matchPercentage, `case ${i} ${f.family}`).toBe(expected);
        expect(f.matchPercentage).toBeGreaterThanOrEqual(Math.min(...memberScores));
        expect(f.matchPercentage).toBeLessThanOrEqual(Math.max(...memberScores));
        expect(Number.isFinite(f.matchPercentage)).toBe(true);
      }
      const famA = familyMatches.find((f) => f.family === 'FamA')!;
      const d1 = byId.get('D1')!.matchPercentage;
      const d2 = byId.get('D2')!.matchPercentage;
      expect(famA.matchPercentage).toBe(Number(((d1 + d2) / 2).toFixed(2)));
      expect(famA.matchPercentage).toBeLessThan(Math.max(d1, d2) + 0.01);
      // Single-member family inherits its member's already-calibrated value, not a re-calibration.
      const famB = familyMatches.find((f) => f.family === 'FamB')!;
      expect(famB.matchPercentage).toBe(byId.get('D3')!.matchPercentage);
      if (byId.get('D3')!.matchPercentage > 0 && byId.get('D3')!.matchPercentage < 100) {
        expect(famB.matchPercentage).not.toBe(Number(calibrateMatchPercentage(byId.get('D3')!.matchPercentage).toFixed(2)));
      }
      for (let j = 1; j < familyMatches.length; j++) {
        expect(familyMatches[j - 1].matchPercentage).toBeGreaterThanOrEqual(familyMatches[j].matchPercentage);
      }
    }
  }, 120000);
});
