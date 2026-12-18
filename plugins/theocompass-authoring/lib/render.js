/**
 * Pure builder for the review checklist's dsh-ui spec.
 *
 * Low-attention items (score 0-3) are not carded: they appear in one compact
 * "skimmable" list so the reviewer only gets form controls for what actually
 * needs a look. The submit action still carries only the carded items'
 * decisions; skimmed items are recorded as Implement unless the overall note
 * says otherwise.
 *
 * @module theocompass-authoring/render
 */
import { phaseInfo } from './checklist.js';
import { AXIS_OPTIONS } from '../../../shared/rules/scoring.js';

/** Sanitize a key into a field id fragment. */
export const san = (key) => String(key).replace(/[^A-Za-z0-9]+/g, '_');

/** Skimmable (not carded) when the review-attention score is 0-3. */
export const isSkim = (item) => Number.isInteger(item.score) && item.score <= 3;

/** Review-attention band label for a score. */
export const band = (score) => {
  if (!Number.isInteger(score)) return 'unscored';
  if (score >= 7) return 'read closely and decide';
  if (score >= 4) return 'quick check';
  return 'safe to skim';
};

/** Answer-scoring lists: [{option_id, answer_text, score}] or [{option_id, score}]. */
export const isScoreList = (value) =>
  Array.isArray(value) &&
  value.every((entry) => entry && typeof entry === 'object' && typeof entry.option_id === 'string' && 'score' in entry);

/** Short human label of the dimension behind a scoring:/hidden: item target. */
export const axisLabel = (item) => {
  const raw = typeof item.target === 'string' ? item.target.split(':')[1] ?? '' : '';
  const option = AXIS_OPTIONS.find((axis) => axis.key.replace(/_avg$/, '').toLowerCase() === raw.toLowerCase());
  return option ? option.label : raw;
};

/** Cell text for a score value; N/A variants render as N/A. */
export const scoreCell = (score) => (score === 'N/A' || score === null || score === undefined || score === '' ? 'N/A' : String(score));

/** Collapse whitespace and truncate for the skim list. */
const short = (text, max = 70) => {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

const suffixOf = (id) => (id.includes('_') ? id.split('_').slice(-1)[0] : id);

/** One-line source list for a card footer. */
const sourcesText = (sources) =>
  (sources ?? [])
    .map((source) => {
      if (typeof source === 'string') return source;
      if (!source) return '';
      return source.url ? `${source.title} (${source.url})` : source.title;
    })
    .filter(Boolean)
    .join('; ');

/**
 * Compact one-line summary of a skimmable item for the skim list.
 * @param {any} item Review item.
 * @returns {string}
 */
export function skimSummary(item) {
  const isChange = item.kind === 'change';
  const target = String(item.target ?? '');
  if (isScoreList(item.value)) {
    const list = item.value;
    if (!isChange) return `${list.length} answer scores kept`;
    const before = isScoreList(item.before) ? item.before : [];
    const beforeById = new Map(before.map((entry) => [entry.option_id, entry.score]));
    const moved = list.filter((entry) => beforeById.get(entry.option_id) !== entry.score);
    if (moved.length === 0) return `${list.length} answer scores kept`;
    const detail = moved
      .map((entry) => `${suffixOf(entry.option_id)} ${scoreCell(beforeById.get(entry.option_id))}→${scoreCell(entry.score)}`)
      .join(', ');
    return `${moved.length}/${list.length} answer scores changed: ${short(detail, 160)}`;
  }
  if (target.startsWith('hidden:')) {
    return isChange ? `weight ${scoreCell(item.before)} → ${scoreCell(item.value)}` : `weight kept at ${scoreCell(item.value)}`;
  }
  return isChange ? `${short(item.before)} → ${short(item.value)}` : `kept: ${short(item.value)}`;
}

/**
 * One table for an answer-scoring list: option, answer text and current/proposed score.
 * @param {any} item
 * @param {boolean} isChange
 * @param {Map<string, string>} answerTexts
 */
const scoringTable = (item, isChange, answerTexts) => {
  const list = isScoreList(item.value) ? item.value : [];
  const before = isChange && isScoreList(item.before) ? item.before : [];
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

/**
 * Build the dsh-ui checklist spec for one saved review.
 * @param {any} review Review object (see lib/checklist.js normalize).
 * @param {{answerTexts?: Map<string, string>}} [options]
 * @returns {{title: string, gap: number, items: any[]}}
 */
export function buildChecklistSpec(review, { answerTexts = new Map() } = {}) {
  const info = phaseInfo(review.phase);
  const all = Array.isArray(review.items) ? review.items : [];
  const skim = all.filter(isSkim);
  const carded = all.filter((item) => !isSkim(item));
  const counts = { change: 0, keep: 0, high: 0 };
  for (const item of all) {
    if (item.kind === 'keep') counts.keep += 1;
    else counts.change += 1;
    if (Number.isInteger(item.score) && item.score >= 7) counts.high += 1;
  }

  const items = [];
  items.push({
    type: 'text',
    size: 'body',
    content:
      `${all.length} pieces of data: ${counts.change} ${counts.change === 1 ? 'CHANGE' : 'CHANGEs'} (proposed changes) and ` +
      `${counts.keep} unchanged (KEEP). ${counts.high} ${counts.high === 1 ? 'item needs' : 'items need'} a close read (score 7-10). ` +
      `${carded.length} ${carded.length === 1 ? 'item is' : 'items are'} shown as cards for review; ${skim.length} skimmable ` +
      `${skim.length === 1 ? 'item is' : 'items are'} listed below only.`,
  });
  items.push({
    type: 'text',
    size: 'muted',
    content:
      'Review score /10: 7-10 read closely and decide · 4-6 quick check · 0-3 safe to skim. ' +
      'On a card: Implement = accept the proposal (KEEP: keep as is), Not implement = reject it; a comment can stand alone. ' +
      'Skimmed items are recorded as Implement unless your overall note asks for details or a different decision — the checklist is only for reviewing, ' +
      'and nothing is written to the database until you ask me to apply.',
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
    const score = Number.isInteger(item.score) ? `${item.score}/10 — ${band(item.score)}` : 'unscored';
    const scoring = String(item.target ?? '').startsWith('scoring:');
    const body = [];
    if (scoring) {
      body.push({ type: 'text', content: `Dimension: ${axisLabel(item)} (${item.target})`, size: 'caption', tone: 'muted' });
      body.push(scoringTable(item, item.kind === 'change', answerTexts));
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
      id: `c_${san(item.key)}`,
    });
    body.push({
      type: 'segmented-control',
      options: ['Implement', 'Not implement'],
      label: 'Your decision',
      id: `d_${san(item.key)}`,
    });
    items.push({ type: 'card', title: `${kind} · ${item.label ?? item.key} · score ${score}`, items: body });
  }

  items.push({
    type: 'textarea',
    label: 'Overall note (optional)',
    placeholder: 'Anything that applies to the whole checklist, or a request for more detail on a skimmed item',
    rows: 2,
    value: review.note ?? '',
    id: 'review_note',
  });
  items.push({
    type: 'submit',
    label: 'Save decisions & comments',
    action: `save_${san(review.taskKey ?? `${review.phase}:${review.id}`)}`,
  });

  return {
    title: `${review.id} · ${info ? info.title : review.phase} — review checklist`,
    gap: 12,
    items,
  };
}
