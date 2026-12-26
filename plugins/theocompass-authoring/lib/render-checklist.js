import { phaseInfo } from './checklist.js';
import { SCORE_CARD_MIN } from './checklist-rules.js';
import { AXIS_OPTIONS } from '../../../shared/rules/scoring.js';
import { checkAuthoringItems } from '../../../shared/rules/authoring.js';
import { looksGenerated, reviewModeOf } from './mode.js';
export const san = (key) => String(key).replace(/[^A-Za-z0-9]+/g, '_');
export function flaggedTargets(review) {
  const items = Array.isArray(review?.items) ? review.items : [];
  const map = new Map();
  let findings = [];
  try {
    findings = checkAuthoringItems(review?.phase, items);
  } catch {
    findings = [];
  }
  const targets = new Set(items.map((item) => String(item?.target ?? '').toLowerCase()));
  for (const f of Array.isArray(findings) ? findings : []) {
    if (f?.severity !== 'error') continue;
    const raw = String(f?.target ?? '').toLowerCase();
    const key = targets.has(raw) ? raw : '*';
    const list = map.get(key);
    if (list) list.push(f);
    else map.set(key, [f]);
  }
  return map;
}
export function cardReason(item, flagged) {
  const target = String(item?.target ?? '').toLowerCase();
  const own = flagged && typeof flagged.get === 'function' ? flagged.get(target) ?? [] : [];
  const global = flagged && typeof flagged.get === 'function' ? flagged.get('*') ?? [] : [];
  const findings = own.length > 0 ? own : global;
  if (findings.length > 0) return `flagged by ${findings[0].rule ?? 'rule'}`;
  if (Number.isInteger(item?.score) && item.score >= SCORE_CARD_MIN) return `attention ${item.score}/10`;
  return null;
}
export const isCardItem = (item, flagged) => cardReason(item, flagged) !== null;
export const isAutoItem = (item, flagged) => cardReason(item, flagged) === null;
export function autoApproveClean(phase, items, { decidedKeys = [], note = '', mode = null } = {}) {
  const list = Array.isArray(items) ? items : [];
  const effectiveMode = mode ?? (looksGenerated(list) ? 'generate' : 'review');
  if (phase !== 'denomination-data' && effectiveMode === 'generate') return { items: list, autoApproved: [] };
  if (typeof note === 'string' && note.trim() !== '') return { items: list, autoApproved: [] };
  const flagged = flaggedTargets({ phase, items: list });
  const decided = new Set(decidedKeys);
  const autoApproved = [];
  const next = list.map((item) => {
    if (item?.decision === 'pending' && !decided.has(item.key) && isAutoItem(item, flagged)) {
      autoApproved.push(item.key);
      return { ...item, decision: 'implement', auto: true };
    }
    return item;
  });
  return { items: next, autoApproved };
}
export const band = (score) => {
  if (!Number.isInteger(score)) return 'unscored';
  if (score >= SCORE_CARD_MIN) return 'read closely and decide';
  if (score >= 4) return 'quick check';
  return 'low attention (listed unless a rule error flags it)';
};
export const isScoreList = (value) =>
  Array.isArray(value) &&
  value.every((entry) => entry && typeof entry === 'object' && typeof entry.option_id === 'string' && 'score' in entry);
export const isAxisValue = (value) =>
  Boolean(value) &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  'hidden' in value &&
  isScoreList(value.scoring);
export const axisLabel = (item) => {
  const raw = typeof item.target === 'string' ? item.target.split(':')[1] ?? '' : '';
  const option = AXIS_OPTIONS.find((axis) => axis.key.replace(/_avg$/, '').toLowerCase() === raw.toLowerCase());
  return option ? option.label : raw;
};
export const scoreCell = (score) => (score === 'N/A' || score === null || score === undefined || score === '' ? 'N/A' : String(score));
const short = (text, max = 70) => {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};
const suffixOf = (id) => (id.includes('_') ? id.split('_').slice(-1)[0] : id);
const sourcesText = (sources) =>
  (sources ?? [])
    .map((source) => {
      if (typeof source === 'string') return source;
      if (!source) return '';
      if (source.inferred === true) return `${source.title} (inferred)`;
      return source.url ? `${source.title} (${source.url})` : source.title;
    })
    .filter(Boolean)
    .join('; ');
const scoreListSummary = (list, beforeList, isChange) => {
  if (!isChange) return `${list.length} answer scores kept`;
  const before = isScoreList(beforeList) ? beforeList : [];
  const beforeById = new Map(before.map((entry) => [entry.option_id, entry.score]));
  const moved = list.filter((entry) => beforeById.get(entry.option_id) !== entry.score);
  if (moved.length === 0) return `${list.length} answer scores kept`;
  const detail = moved
    .map((entry) => `${suffixOf(entry.option_id)} ${scoreCell(beforeById.get(entry.option_id))}→${scoreCell(entry.score)}`)
    .join(', ');
  return `${moved.length}/${list.length} answer scores changed: ${short(detail, 160)}`;
};
export function skimSummary(item) {
  const isChange = item.kind === 'change';
  const target = String(item.target ?? '');
  if (isAxisValue(item.value)) {
    const prior = item.before && typeof item.before === 'object' ? item.before : {};
    const hiddenChanged = isChange && scoreCell(prior.hidden) !== scoreCell(item.value.hidden);
    const hiddenText = hiddenChanged
      ? `weight ${scoreCell(prior.hidden)} → ${scoreCell(item.value.hidden)}`
      : `weight kept at ${scoreCell(item.value.hidden)}`;
    return `${hiddenText}; ${scoreListSummary(item.value.scoring, prior.scoring, isChange)}`;
  }
  if (isScoreList(item.value)) {
    const list = item.value;
    return scoreListSummary(list, item.before, isChange);
  }
  if (target.startsWith('hidden:')) {
    return isChange ? `weight ${scoreCell(item.before)} → ${scoreCell(item.value)}` : `weight kept at ${scoreCell(item.value)}`;
  }
  return isChange ? `${short(item.before)} → ${short(item.value)}` : `kept: ${short(item.value)}`;
}
const scoringTable = (valueList, beforeList, isChange, answerTexts) => {
  const list = isScoreList(valueList) ? valueList : [];
  const before = isChange && isScoreList(beforeList) ? beforeList : [];
  const beforeById = new Map(before.map((entry) => [entry.option_id, entry.score]));
  const rows = list.map((entry) => {
    const text = answerTexts.get(entry.option_id) ?? entry.answer_text ?? entry.option_id;
    const base = [suffixOf(entry.option_id), String(text)];
    return isChange ? [...base, scoreCell(beforeById.get(entry.option_id)), scoreCell(entry.score)] : [...base, scoreCell(entry.score)];
  });
  return isChange
    ? { type: 'table', columns: ['#', 'Answer', 'Current', 'Proposed'], rows }
    : { type: 'table', columns: ['#', 'Answer', 'Score 0-100'], rows };
};
export function buildChecklistSpec(review, { answerTexts = new Map(), idPrefix = '', submit = true } = {}) {
  const info = phaseInfo(review.phase);
  const all = Array.isArray(review.items) ? review.items : [];
  const mode = reviewModeOf(review);
  const forceCards = mode === 'generate' && review.phase !== 'denomination-data';
  const flagged = flaggedTargets(review);
  const reasonOf = (item) => cardReason(item, flagged) ?? (forceCards ? 'generated item — confirm or reject' : null);
  const reasons = new Map(all.map((item) => [item, reasonOf(item)]));
  const skim = all.filter((item) => reasons.get(item) === null);
  const carded = all.filter((item) => reasons.get(item) !== null);
  const counts = { change: 0, keep: 0, high: 0, flagged: 0 };
  for (const item of all) {
    if (item.kind === 'keep') counts.keep += 1;
    else counts.change += 1;
    if (Number.isInteger(item.score) && item.score >= SCORE_CARD_MIN) counts.high += 1;
    const reason = reasons.get(item);
    if (typeof reason === 'string' && reason.startsWith('flagged by')) counts.flagged += 1;
  }
  const items = [];
  items.push({
    type: 'text',
    size: 'body',
    content:
      `${all.length} pieces of data: ${counts.change} ${counts.change === 1 ? 'CHANGE' : 'CHANGEs'} (proposed changes) and ` +
      `${counts.keep} unchanged (KEEP). ${carded.length} ${carded.length === 1 ? 'item is' : 'items are'} shown as cards for review ` +
      `(${counts.high} judgment ${counts.high === 1 ? 'item' : 'items'} scored 7-10, ${counts.flagged} flagged by a rule error)` +
      (forceCards
        ? `; every generated item needs your explicit Implement — nothing is auto-approved and there is no plain list.`
        : `; ${skim.length} ${skim.length === 1 ? 'other item is' : 'other items are'} shown only as a plain list (no checklist controls) and taken as Implement when you submit.`),
  });
  if (mode === 'generate') {
    items.push({
      type: 'text',
      size: 'muted',
      content:
        'Generation checklist: these items create new data rather than edit an existing value. ' +
        (review.phase === 'denomination-data'
          ? 'Listed deterministic-clean items auto-approve as Implement when you submit (unless carded or you add an overall note).'
          : 'Nothing is auto-approved: every generated item needs your explicit Implement on its card.'),
    });
  }
  items.push({
    type: 'text',
    size: 'muted',
    content: forceCards
      ? 'Generation checklist: every generated item is shown as a card regardless of score, because nothing is auto-approved. ' +
        'On a card: Implement = accept the generated value, Not implement = reject it; a comment can stand alone. ' +
        'Nothing is written to the database until you ask me to apply.'
      : 'Review score /10: 7-10 read closely and decide (card) · below 7 deterministic-clean (plain list) — unless a deterministic rule error flags the item, which always makes it a card. ' +
        'Soft warnings (e.g. preferred length) and unscored legacy items never open a card. ' +
        'On a card: Implement = accept the proposal (KEEP: keep as is), Not implement = reject it; a comment can stand alone. ' +
        (mode === 'generate'
          ? 'Listed deterministic-clean items are recorded as Implement when you submit unless the overall note asks for details or a different decision. '
          : 'Listed items are recorded as Implement unless your overall note asks for details or a different decision. ') +
        'The checklist is only for reviewing, and nothing is written to the database until you ask me to apply.',
  });
  if (skim.length > 0) {
    items.push({
      type: 'list',
      items: skim.map((item) => {
        const kind = item.kind === 'keep' ? 'KEEP' : 'CHANGE';
        const score = Number.isInteger(item.score) ? ` [${item.score}/10]` : '';
        return `${kind} · ${item.label ?? item.key}${score} — ${skimSummary(item)}`;
      }),
    });
  }
  for (const item of carded) {
    const kind = item.kind === 'keep' ? 'KEEP' : 'CHANGE';
    const reason = reasons.get(item);
    const why =
      typeof reason === 'string' && reason.startsWith('flagged by')
        ? ` · ${reason}`
        : reason === 'generated item — confirm or reject'
          ? ' · generated data, not auto-approved'
          : '';
    const score = Number.isInteger(item.score) ? `${item.score}/10 — ${band(item.score)}${why}` : `unscored${why}`;
    const scoring = String(item.target ?? '').startsWith('scoring:');
    const axis = isAxisValue(item.value);
    const body = [];
    if (axis) {
      body.push({ type: 'text', content: `Dimension: ${axisLabel(item)} (${item.target})`, size: 'caption', tone: 'muted' });
      const hiddenPairs =
        item.kind === 'change'
          ? [{ key: 'Dimension weight', value: `${scoreCell(item.before?.hidden)} → ${scoreCell(item.value.hidden)}` }]
          : [{ key: 'Dimension weight (kept)', value: scoreCell(item.value.hidden) }];
      body.push({ type: 'keyvalue', pairs: hiddenPairs });
      body.push({ type: 'text', content: 'Answer scoring for this axis', size: 'caption', tone: 'muted' });
      body.push(scoringTable(item.value.scoring, item.before?.scoring, item.kind === 'change', answerTexts));
    } else if (scoring) {
      body.push({ type: 'text', content: `Dimension: ${axisLabel(item)} (${item.target})`, size: 'caption', tone: 'muted' });
      body.push(scoringTable(item.value, item.before, item.kind === 'change', answerTexts));
    } else {
      const pairs =
        item.kind === 'change'
          ? [
              { key: 'Current', value: String(item.before ?? '') },
              { key: 'Proposed', value: String(item.value ?? '') },
            ]
          : [{ key: 'Value (kept)', value: String(item.value ?? '') }];
      body.push({ type: 'keyvalue', pairs });
    }
    body.push({ type: 'text', content: `Why: ${item.rationale ?? ''}`, size: 'body' });
    const sources = sourcesText(item.sources);
    if (sources) body.push({ type: 'text', content: `Sources: ${sources}`, size: 'caption', tone: 'muted' });
    if (item.comment) body.push({ type: 'text', content: `Your previous comment: ${item.comment}`, size: 'caption', tone: 'muted' });
    body.push({
      type: 'textarea',
      label: 'Your comment (optional) — e.g. verify this claim, or write the replacement you want',
      placeholder: 'Leave blank if you have no comment',
      rows: 2,
      value: item.comment ?? '',
      id: `${idPrefix}c_${san(item.key)}`,
    });
    body.push({
      type: 'segmented-control',
      options: ['Implement', 'Not implement'],
      label: 'Your decision',
      id: `${idPrefix}d_${san(item.key)}`,
    });
    items.push({ type: 'card', title: `${kind} · ${item.label ?? item.key} · score ${score}`, items: body });
  }
  items.push({
    type: 'textarea',
    label: 'Overall note (optional)',
    placeholder: 'Anything that applies to the whole checklist, or a request for more detail on a skimmed item',
    rows: 2,
    value: review.note ?? '',
    id: `${idPrefix}review_note`,
  });
  if (submit) {
    items.push({
      type: 'submit',
      label: 'Save decisions & comments',
      action: `save_${san(review.taskKey ?? `${review.phase}:${review.id}`)}`,
    });
  }
  return {
    title: `${review.id} · ${info ? info.title : review.phase} — review checklist`,
    gap: 12,
    items,
  };
}
