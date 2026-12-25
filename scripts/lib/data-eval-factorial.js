'use strict';
const { mean } = require('./data-eval-util.js');

function factorCombinations(factors) {
  const total = 2 ** factors.length;
  const out = [];
  for (let mask = 0; mask < total; mask++) {
    const levels = factors.map((_, i) => (mask >> i) & 1);
    out.push({ code: levels.join(''), levels });
  }
  return out;
}

// For a 2x2 design: first factor is bit 0 ("10" = first-only), second is bit
// 1 ("01" = second-only). All effects are in the metric's own units.
function twoFactorEffects(values) {
  const baseline = values['00'], firstOnly = values['10'], secondOnly = values['01'], both = values['11'];
  if (![baseline, firstOnly, secondOnly, both].every(v => typeof v === 'number' && Number.isFinite(v))) return null;
  return {
    baseline, firstOnly, secondOnly, both,
    firstAlone: firstOnly - baseline,
    secondAlone: secondOnly - baseline,
    bothDelta: both - baseline,
    interaction: both - firstOnly - secondOnly + baseline,
    firstAtSecondCandidate: both - secondOnly,
    secondAtFirstCandidate: both - firstOnly,
    firstMainEffect: ((firstOnly - baseline) + (both - secondOnly)) / 2,
    secondMainEffect: ((secondOnly - baseline) + (both - firstOnly)) / 2,
  };
}

// N-way factorial effect summary for a balanced full grid. Each factor's main
// effect averages level 1 minus level 0 over all contexts of the other factors.
// baselineAlone/candidateUndo are the effect at the all-baseline and
// all-candidate corners; pairwise interaction is averaged over all other
// factors' contexts.
function multiFactorEffects(factorKeys, values) {
  const k = factorKeys.length;
  const total = 2 ** k;
  const codes = Object.keys(values).filter(code => /^[01]+$/.test(code) && code.length === k && Number.isFinite(values[code]));
  if (codes.length !== total) return null;
  const baselineCode = '0'.repeat(k), candidateCode = '1'.repeat(k);
  const flip = (code, i) => `${code.slice(0, i)}${code[i] === '1' ? '0' : '1'}${code.slice(i + 1)}`;
  const factors = factorKeys.map((key, i) => {
    const one = codes.filter(code => code[i] === '1');
    const zero = codes.filter(code => code[i] === '0');
    const level1Mean = mean(one.map(code => values[code]));
    const level0Mean = mean(zero.map(code => values[code]));
    return {
      key, level0Mean, level1Mean, mainEffect: level1Mean - level0Mean,
      baselineAlone: values[flip(baselineCode, i)] - values[baselineCode],
      candidateUndo: values[candidateCode] - values[flip(candidateCode, i)],
    };
  });
  const interactions = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const slices = codes.filter(code => code[i] === '0' && code[j] === '0');
      const effect = mean(slices.map(code => {
        const both = `${code.slice(0, i)}1${code.slice(i + 1, j)}1${code.slice(j + 1)}`;
        const onlyI = flip(code, i), onlyJ = flip(code, j);
        return values[both] - values[onlyI] - values[onlyJ] + values[code];
      }));
      interactions.push({ pair: [factorKeys[i], factorKeys[j]], effect });
    }
  }
  interactions.sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
  return {
    baseline: values[baselineCode], candidate: values[candidateCode],
    totalDelta: values[candidateCode] - values[baselineCode],
    factors, interactions,
  };
}


module.exports = { factorCombinations, twoFactorEffects, multiFactorEffects };
