import { AXIS_KEYS } from './labels.js';
import { finding } from './authoring-text.js';
function hiddenValue(raw) {
  if (raw === null || raw === undefined) return { kind: 'na' };
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (text === '' || text.toUpperCase() === 'N/A') return { kind: 'na' };
    const num = Number(text);
    if (!Number.isFinite(num) || num < 0 || num > 100) return { kind: 'invalid' };
    return { kind: 'number', value: num };
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 100) return { kind: 'invalid' };
  return { kind: 'number', value: raw };
}
export function checkHiddenState(state, options = {}) {
  const out = [];
  const present = Array.isArray(state?.options) ? state.options : [];
  const knownIds = present.map((option) => String(option?.id ?? ''));
  const expectedIds = Array.isArray(options.optionIds) ? options.optionIds.map(String) : knownIds;
  for (const id of expectedIds) {
    if (!knownIds.includes(id)) {
      out.push(finding('authoring_hidden_option_coverage', 'options', 'error', `option ${id} is missing answer scoring.`));
    }
  }
  const hiddenDims = state?.hidden_dimensions && typeof state.hidden_dimensions === 'object' ? state.hidden_dimensions : {};
  const axes = AXIS_KEYS.filter((axis) => Object.prototype.hasOwnProperty.call(hiddenDims, axis));
  for (const axis of axes) {
    const target = `axis:${axis}`;
    const hidden = hiddenValue(hiddenDims[axis]);
    if (hidden.kind === 'invalid') {
      out.push(
        finding('authoring_hidden_value', target, 'error', `hidden weight for ${axis} is invalid; use a number 0–100 or "N/A".`),
      );
    } else if (hidden.kind === 'number' && hidden.value === 0) {
      out.push(
        finding(
          'authoring_hidden_zero',
          target,
          'error',
          `hidden weight for ${axis} is 0; 0 is not valid for hidden dimensions — use a positive weight (any positive value counts) or "N/A" when the axis does not apply.`,
        ),
      );
    }
    const cells = [];
    for (const option of present) {
      const id = String(option?.id ?? '');
      const scoring = option?.scoring && typeof option.scoring === 'object' ? option.scoring : {};
      if (!Object.prototype.hasOwnProperty.call(scoring, axis)) {
        out.push(
          finding(
            'authoring_hidden_option_coverage',
            target,
            'error',
            `option ${id} has no score for ${axis}; list every option once (number 0–100 or "N/A").`,
          ),
        );
        cells.push({ id, missing: true, parsed: { kind: 'invalid' } });
        continue;
      }
      const parsed = hiddenValue(scoring[axis]);
      if (parsed.kind === 'invalid') {
        out.push(
          finding(
            'authoring_option_score_value',
            target,
            'error',
            `option ${id} score for ${axis} is invalid; use a number 0–100 or "N/A" ("N/A" is not 0).`,
          ),
        );
      }
      cells.push({ id, missing: false, parsed });
    }
    const scored = cells.filter((cell) => !cell.missing && cell.parsed.kind === 'number');
    const naCells = cells.filter((cell) => !cell.missing && cell.parsed.kind === 'na');
    if (hidden.kind === 'na') {
      for (const cell of scored) {
        out.push(
          finding(
            'authoring_axis_n_a_mismatch',
            target,
            'error',
            `hidden ${axis} is "N/A" (dropped) but option ${cell.id} scores ${cell.parsed.value}; a dropped axis is "N/A" in its scoring list and its hidden weight.`,
          ),
        );
      }
    } else if (hidden.kind === 'number') {
      for (const cell of naCells) {
        out.push(
          finding(
            'authoring_axis_n_a_mismatch',
            target,
            'error',
            `option ${cell.id} is "N/A" for ${axis} but the hidden weight is ${hidden.value}; a dropped axis is "N/A" in both its scoring list and its hidden weight.`,
          ),
        );
      }
      if (
        cells.length > 0 &&
        cells.every((cell) => !cell.missing && cell.parsed.kind === 'number') &&
        scored.every((cell) => cell.parsed.value === scored[0].parsed.value)
      ) {
        out.push(
          finding(
            'authoring_axis_all_tied',
            target,
            'error',
            `all ${cells.length} options score ${scored[0].parsed.value} on ${axis} — they are tied, so drop the axis: hidden "N/A" and every option score "N/A".`,
          ),
        );
      }
    }
  }
  return out;
}
export function checkHiddenItems(items) {
  const out = [];
  const optionMap = new Map();
  const hiddenDims = {};
  const seen = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    const target = String(item?.target ?? '');
    const [head, rawAxis] = target.split(':');
    if (head !== 'axis' || !rawAxis) continue;
    const axis = AXIS_KEYS.find((key) => key.toLowerCase() === rawAxis.toLowerCase());
    if (axis === undefined) {
      out.push(finding('authoring_axis_target', target, 'error', `unknown axis "${rawAxis}"; use one of: ${AXIS_KEYS.join(', ')}.`));
      continue;
    }
    seen.add(axis);
    const value = item?.value;
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      !Object.prototype.hasOwnProperty.call(value, 'hidden') ||
      !Array.isArray(value.scoring)
    ) {
      out.push(
        finding(
          'authoring_hidden_value_shape',
          `axis:${axis}`,
          'error',
          `value for axis:${axis} must be {hidden, scoring: [...]} — the hidden weight and one score per option.`,
        ),
      );
      continue;
    }
    hiddenDims[axis] = value.hidden;
    for (const entry of value.scoring) {
      const optionId = entry && typeof entry === 'object' ? entry.option_id ?? entry.optionId : undefined;
      if (typeof optionId !== 'string' || optionId.trim() === '') {
        out.push(finding('authoring_hidden_option_coverage', `axis:${axis}`, 'error', `a scoring entry for ${axis} has no option_id.`));
        continue;
      }
      if (!optionMap.has(optionId)) optionMap.set(optionId, { id: optionId, scoring: {} });
      optionMap.get(optionId).scoring[axis] = entry.score;
    }
  }
  const optionIds = [...optionMap.keys()];
  for (const option of optionMap.values()) {
    for (const axis of seen) {
      if (!Object.prototype.hasOwnProperty.call(option.scoring, axis)) {
        out.push(
          finding(
            'authoring_hidden_option_coverage',
            `axis:${axis}`,
            'error',
            `scoring for axis:${axis} has no entry for option ${option.id}; list every option exactly once.`,
          ),
        );
      }
    }
  }
  return [...out, ...checkHiddenState({ options: [...optionMap.values()], hidden_dimensions: hiddenDims }, { optionIds })];
}
