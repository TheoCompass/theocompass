/**
 * Automatic authoring checks (docs/DATA_AUTHORING_RULES.md §1–§4).
 *
 * The validator and the admin API check *structure* (labels, option counts,
 * pairing). These checks cover the rules that only matter while authoring a
 * checklist: word limits, technical words, hidden-dimension zeroes, dropped
 * axes, all-tied axes, silence pairs and the denomination profile.
 *
 * Pure and dependency-free so the same checks run in the DSH authoring plugin
 * (save time and apply preflight), in tests, and in the browser if needed.
 *
 * Finding shape: `{rule, target, severity: 'error'|'warn', message}` where
 * `target` uses the authoring checklist grammar (`option:<id>:answer_text`,
 * `axis:<Axis>`, `denomination:<field>`, `answer:<Q>:<field>`, `question:text`,
 * `options`), so callers can map a finding back to the item that caused it.
 *
 * Reviewer judgement stays for wording clarity, option exclusivity/coverage,
 * whether an inference is a fact, the relevance rating, and source-type
 * certainty caps (§4, §3.3): source type is not part of the admin record.
 *
 * @module @theocompass/rules/authoring
 */

import { familyError } from './families.js';
import { AXIS_KEYS, CERTAINTY_LABELS, TOLERANCE_LABELS, isActive } from './labels.js';
import {
  CERTAINTY_ORDER,
  certaintyCapFor,
  isCitableSource,
  sourceStrengthOf,
} from './provenance.js';

/** Hard caps and preferred ranges from §1 and §3.1. */
export const AUTHORING_LIMITS = Object.freeze({
  answerTextMaxWords: 15,
  answerTextPreferredMaxWords: 10,
  descriptionMaxWords: 35,
  descriptionPreferredMaxWords: 30,
  labelMaxWords: 4,
  regionMaxWords: 4,
  optionMinCount: 2,
});

/**
 * Technical theological words banned in question wording, answers and
 * descriptions (labels are exempt). A flagging list per §4.3 — not a
 * dictionary: a hit is a prompt to rephrase, and a miss is not proof.
 */
export const TECHNICAL_TERMS = Object.freeze([
  'sacrament',
  'sacramental',
  'trinity',
  'trinitarian',
  'exegesis',
  'exegetical',
  'hermeneutic',
  'hermeneutics',
  'hermeneutical',
  'eschatology',
  'eschatological',
  'eschatologically',
  'soteriology',
  'soteriological',
  'christology',
  'christological',
  'ecclesiology',
  'ecclesiological',
  'pneumatology',
  'pneumatological',
  'substitutionary',
  'penal substitution',
  'transubstantiation',
  'consubstantiation',
  'panentheism',
  'theosis',
  'deification',
  'filioque',
  'inerrancy',
  'infallibility',
  'hypostatic',
  'homoousios',
  'kenosis',
  'kenotic',
  'monergism',
  'synergism',
  'arminianism',
  'calvinism',
  'scholasticism',
  'parousia',
  'imputation',
  'imputed',
  'pedobaptism',
  'paedobaptism',
  'sola scriptura',
  'sola fide',
  'apophatic',
  'kataphatic',
  'perichoresis',
  'anamnesis',
  'epiclesis',
  'premillennialism',
  'amillennialism',
  'postmillennialism',
  'dispensationalism',
  'cessationism',
  'continuationism',
  'magisterium',
  'perspicuity',
  'conciliar',
  'apostolicity',
  'catholicity',
  'theologoumenon',
  'theologumenon',
  'dogmatics',
  'regulative principle',
]);

/**
 * @typedef {{rule: string, target: string, severity: 'error' | 'warn', message: string}} AuthoringFinding
 */

/**
 * @param {string} rule Rule id.
 * @param {string} target Checklist target.
 * @param {'error' | 'warn'} severity `error` blocks save/apply; `warn` is advice.
 * @param {string} message Human-readable finding.
 * @returns {AuthoringFinding}
 */
function finding(rule, target, severity, message) {
  return { rule, target, severity, message };
}

/**
 * Count whitespace-separated words.
 * @param {unknown} text
 * @returns {number}
 */
export function countWords(text) {
  return String(text ?? '').trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Lowercase, tokenize to words, and return the matchable form.
 * @param {string} text
 * @returns {string} Words joined by single spaces, wrapped in spaces.
 */
function plainForm(text) {
  return ` ${String(text ?? '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z]+/g, ' ').trim()} `;
}

/**
 * Technical-word hits in a piece of text (phrase and simple plural matching).
 * @param {unknown} text
 * @returns {string[]} Matched terms in list order, deduplicated.
 */
export function technicalTermHits(text) {
  const haystack = plainForm(text);
  const hits = [];
  for (const term of TECHNICAL_TERMS) {
    const needle = plainForm(term);
    if (haystack.includes(needle) || haystack.includes(`${needle.trim()}s `) || haystack.includes(`${needle.trim()}es `)) {
      hits.push(term);
    }
  }
  return hits;
}

/**
 * Word-count findings for one field, plus technical-word findings where the
 * field bans them.
 * @param {AuthoringFinding[]} out Findings accumulator.
 * @param {string} target Checklist target.
 * @param {unknown} raw Value.
 * @param {'answer_text' | 'description' | 'label'} kind Field kind.
 * @param {string} label Human-readable field name.
 * @returns {void}
 */
function textFindings(out, target, raw, kind, label) {
  const text = String(raw ?? '');
  const words = countWords(text);
  if (kind === 'label') {
    if (words > AUTHORING_LIMITS.labelMaxWords) {
      out.push(
        finding(
          'authoring_label_length',
          target,
          'error',
          `${label} is ${words} words; the cap is ${AUTHORING_LIMITS.labelMaxWords} (1–2 preferred).`,
        ),
      );
    }
    return;
  }
  const max = kind === 'answer_text' ? AUTHORING_LIMITS.answerTextMaxWords : AUTHORING_LIMITS.descriptionMaxWords;
  const preferred =
    kind === 'answer_text' ? AUTHORING_LIMITS.answerTextPreferredMaxWords : AUTHORING_LIMITS.descriptionPreferredMaxWords;
  const lengthRule = kind === 'answer_text' ? 'authoring_answer_text_length' : 'authoring_description_length';
  if (words > max) {
    out.push(finding(lengthRule, target, 'error', `${label} is ${words} words; the cap is ${max}.`));
  } else if (words > preferred) {
    out.push(
      finding(
        lengthRule,
        target,
        'warn',
        `${label} is ${words} words; under ${preferred} is preferred — trim unless the extra words add essential information or accuracy.`,
      ),
    );
  }
  for (const term of technicalTermHits(text)) {
    out.push(
      finding(
        'authoring_technical_word',
        target,
        'error',
        `${label} contains the technical word "${term}" — rephrase in plain language (technical words belong in the label only).`,
      ),
    );
  }
}

/**
 * State of one question's content: `{full_text, options: [{id, answer_text,
 * description, theological_label}]}`.
 * @param {object} state
 * @param {{complete?: boolean}} [options] `complete: false` skips the
 *   option-count rule when the state is rebuilt from a partial checklist.
 * @returns {AuthoringFinding[]}
 */
export function checkQuestionContentState(state, { complete = true } = {}) {
  const out = [];
  const options = Array.isArray(state?.options) ? state.options : [];
  if (complete && options.length < AUTHORING_LIMITS.optionMinCount) {
    out.push(
      finding(
        'authoring_option_count',
        'options',
        'error',
        `question has ${options.length} option(s); at least ${AUTHORING_LIMITS.optionMinCount} are required.`,
      ),
    );
  }
  for (const term of technicalTermHits(state?.full_text)) {
    out.push(
      finding(
        'authoring_technical_word',
        'question:text',
        'error',
        `question wording contains the technical word "${term}" — rephrase in plain language.`,
      ),
    );
  }
  for (const option of options) {
    const id = String(option?.id ?? '');
    textFindings(out, `option:${id}:answer_text`, option?.answer_text, 'answer_text', `answer text (${id})`);
    textFindings(out, `option:${id}:description`, option?.description, 'description', `description (${id})`);
    textFindings(out, `option:${id}:theological_label`, option?.theological_label, 'label', `label (${id})`);
  }
  return out;
}

/**
 * Normalize one hidden weight or option score.
 * @param {unknown} raw
 * @returns {{kind: 'na'} | {kind: 'number', value: number} | {kind: 'invalid'}}
 */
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

/**
 * State of one question's hidden dimensions: `{options: [{id, scoring:
 * {axis: number|'N/A'}}], hidden_dimensions: {axis: number|'N/A'}}`.
 * An option's scoring object may omit an axis only when reconstructing from
 * checklist proposals; every included axis must then be present on every
 * option, which is reported as a coverage error.
 *
 * @param {object} state
 * @param {{optionIds?: string[]}} [options] `optionIds` is the full option list
 *   the state must cover (defaults to the options present in the state).
 * @returns {AuthoringFinding[]}
 */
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

/**
 * Rebuild the proposed post-state of a question-content checklist from its
 * items (`question:text` and `option:<id>:<field>`).
 * @param {Array<{target: string, value: unknown}>} items
 * @returns {{full_text: string, options: Array<{id: string, answer_text: string, description: string, theological_label: string}>}}
 */
export function stateFromQuestionContentItems(items) {
  const optionMap = new Map();
  let fullText = '';
  const fields = ['answer_text', 'description', 'theological_label'];
  for (const item of Array.isArray(items) ? items : []) {
    const target = String(item?.target ?? '');
    if (target === 'question:text') {
      fullText = typeof item.value === 'string' ? item.value : '';
      continue;
    }
    const parts = target.split(':');
    if (parts[0] !== 'option' || parts.length !== 3 || !fields.includes(parts[2])) continue;
    if (!optionMap.has(parts[1])) {
      optionMap.set(parts[1], { id: parts[1], answer_text: '', description: '', theological_label: '' });
    }
    optionMap.get(parts[1])[parts[2]] = typeof item.value === 'string' ? item.value : '';
  }
  return { full_text: fullText, options: [...optionMap.values()] };
}

/**
 * Rebuild the proposed post-state of a question-hidden checklist and run the
 * hidden checks. Value shape errors are reported per axis target.
 * @param {Array<{target: string, value: unknown}>} items
 * @returns {AuthoringFinding[]}
 */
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
  // Every axis item must carry the same option set (the union across items).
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

/**
 * Validate a canonical founded-year string (§3.1): `c. 1534`, `1534–1540`,
 * `1054; 1204` (each part may carry `c.`; a range uses an en dash).
 * @param {unknown} raw
 * @returns {string | null} Error message, or null when valid/blank.
 */
export function foundedYearError(raw) {
  const text = String(raw ?? '').trim();
  if (text === '') return null;
  const part = '(?:c\\.\\s?)?\\d{1,4}(?:\\s*–\\s*(?:c\\.\\s?)?\\d{1,4})?';
  const pattern = new RegExp(`^${part}(?:\\s*;\\s*${part})*$`);
  if (pattern.test(text)) return null;
  return `founded_year ${JSON.stringify(text)} is not in a canonical form; use e.g. "c. 1534", "1534–1540" (en dash) or "1054; 1204".`;
}

/**
 * State of one denomination: `{denomination: {name, family, founded_year,
 * region_origin, description, est_members_global, is_active}, answers:
 * [{question_id, answer_text, certainty, tolerance, option_ids}], questions?:
 * [{id, options: [{id}]}], families?: string[]|Set<string>|null}`.
 * @param {object} state
 * @returns {AuthoringFinding[]}
 */
export function checkDenominationState(state) {
  const out = [];
  const d = state?.denomination ?? {};
  const families =
    state?.families == null
      ? null
      : state.families instanceof Set
        ? state.families
        : new Set(state.families);
  const fam = familyError(d.family, families);
  if (fam !== null) out.push(finding(fam.rule, 'denomination:family', 'error', fam.message));

  const founded = foundedYearError(d.founded_year);
  if (founded !== null) out.push(finding('authoring_founded_year_format', 'denomination:founded_year', 'error', founded));

  const region = String(d.region_origin ?? '').trim();
  if (region !== '') {
    const words = countWords(region);
    if (words < 1 || words > AUTHORING_LIMITS.regionMaxWords) {
      out.push(
        finding(
          'authoring_region_words',
          'denomination:region_origin',
          'error',
          `region_origin ${JSON.stringify(region)} is ${words} words; use 1–${AUTHORING_LIMITS.regionMaxWords} words.`,
        ),
      );
    }
  }

  const active = isActive(d.is_active);
  const description = String(d.description ?? '');
  if (active && description.trim() === '') {
    out.push(finding('active_description_empty', 'denomination:description', 'error', 'row is active but Description is empty.'));
  }
  textFindings(out, 'denomination:description', description, 'description', 'denomination description');

  const members = d.est_members_global;
  const hasMembers = members !== null && members !== undefined && String(members).trim() !== '';
  if (hasMembers) {
    if (!active) {
      out.push(
        finding(
          'authoring_members_inactive',
          'denomination:est_members_global',
          'error',
          'est_members_global is set but the denomination is not active; estimate members only for active denominations.',
        ),
      );
    }
    const num = typeof members === 'number' ? members : Number(String(members).trim());
    if (!Number.isFinite(num) || num < 0) {
      out.push(
        finding(
          'authoring_members_value',
          'denomination:est_members_global',
          'error',
          `est_members_global ${JSON.stringify(members)} is not a number; enter a single non-negative number (ranges are not supported by the admin API yet).`,
        ),
      );
    }
  }

  const questionMap = new Map(
    (Array.isArray(state?.questions) ? state.questions : []).map((question) => [question.id, question]),
  );
  for (const answer of Array.isArray(state?.answers) ? state.answers : []) {
    const qid = String(answer?.question_id ?? '');
    const answerText = String(answer?.answer_text ?? '').trim();
    const certainty = String(answer?.certainty ?? '').trim();
    const tolerance = String(answer?.tolerance ?? '').trim();
    const ids = Array.isArray(answer?.option_ids) ? answer.option_ids : [];
    const certTarget = `answer:${qid}:certainty`;
    const tolTarget = `answer:${qid}:tolerance`;
    const answered = answerText !== '' || ids.length > 0;

    if (questionMap.size > 0) {
      const question = questionMap.get(qid);
      if (question === undefined) {
        out.push(finding('denomination_question_exists', `answer:${qid}:answer_text`, 'error', `question ${qid} does not exist in questions.id.`));
      } else if (Array.isArray(question.options)) {
        const known = new Set(question.options.map((option) => option.id));
        for (const id of ids) {
          if (!known.has(id)) {
            out.push(
              finding(
                'authoring_answer_option_unknown',
                `answer:${qid}:option_ids`,
                'error',
                `option ${id} is not on question ${qid}; choose from: ${[...known].join(', ')}.`,
              ),
            );
          }
        }
      }
    }

    if (answered) {
      if (certainty === '') {
        out.push(finding('authoring_answer_incomplete', certTarget, 'error', `question ${qid} has an answer but no certainty; an answered row carries answer + certainty + tolerance.`));
      } else if (!CERTAINTY_LABELS.includes(certainty)) {
        out.push(finding('certainty_allowed', certTarget, 'error', `unknown certainty ${JSON.stringify(certainty)} for ${qid}; allowed: ${CERTAINTY_LABELS.join(', ')}.`));
      }
      if (tolerance === '') {
        out.push(finding('authoring_answer_incomplete', tolTarget, 'error', `question ${qid} has an answer but no tolerance; an answered row carries answer + certainty + tolerance.`));
      } else if (!TOLERANCE_LABELS.includes(tolerance)) {
        out.push(finding('tolerance_allowed', tolTarget, 'error', `unknown tolerance ${JSON.stringify(tolerance)} for ${qid}; allowed: ${TOLERANCE_LABELS.join(', ')}.`));
      }
      continue;
    }
    if (certainty === '' && tolerance === '') continue; // not yet completed — not a silence
    if (silenceKind(certainty, tolerance) === null) {
      out.push(
        finding(
          'authoring_silence_pair',
          certainty === '' ? certTarget : tolTarget,
          'error',
          `question ${qid} has a blank answer but certainty=${JSON.stringify(certainty)} / tolerance=${JSON.stringify(tolerance)}; a silence is exactly (Not Sure + Discerning) or (Certain + Opposed).`,
        ),
      );
    }
  }
  return out;
}

/**
 * The two canonical silences (§3.2): a blank answer explained by a judgment
 * pair. `apathetic` = Not Sure + Discerning; `hostile` = Certain + Opposed.
 * @param {unknown} certainty
 * @param {unknown} tolerance
 * @returns {'apathetic' | 'hostile' | null}
 */
export function silenceKind(certainty, tolerance) {
  const c = String(certainty ?? '').trim();
  const t = String(tolerance ?? '').trim();
  if (c === 'Not Sure' && t === 'Discerning') return 'apathetic';
  if (c === 'Certain' && t === 'Opposed') return 'hostile';
  return null;
}

/** Answer fields that carry the answer itself; citations attach here only. */
const ANSWER_EVIDENCE_FIELDS = new Set(['answer_text', 'option_ids']);
/** Answer fields that are judgments about the answer and are never cited. */
const ANSWER_JUDGMENT_FIELDS = new Set(['certainty', 'tolerance']);

/** @param {any} item @returns {boolean} */
function hasSources(item) {
  return Array.isArray(item?.sources) && item.sources.length > 0;
}

/**
 * @param {any} item Checklist item.
 * @returns {{qid: string, field: string} | null} Answer target parts, when the item names an answer field.
 */
function answerTarget(item) {
  const parts = String(item?.target ?? '').split(':');
  if (parts[0] !== 'answer' || parts.length !== 3 || parts[1] === '' || parts[2] === '') return null;
  return { qid: parts[1], field: parts[2] };
}

/**
 * Findings for citations placed on certainty/tolerance items: they are
 * judgments about the answer, never cited separately (§3.3).
 * @param {Array<{target?: string, sources?: unknown[]}>} items Checklist items.
 * @returns {AuthoringFinding[]}
 */
export function answerLabelCitationFindings(items) {
  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    const at = answerTarget(item);
    if (at === null || !ANSWER_JUDGMENT_FIELDS.has(at.field) || !hasSources(item)) continue;
    out.push(
      finding(
        'authoring_answer_label_cited',
        `answer:${at.qid}:${at.field}`,
        'error',
        `question ${at.qid} attaches sources to ${at.field}; certainty and tolerance are judgments about the answer and are not cited separately. Cite the answer's items (answer_text or option_ids) instead.`,
      ),
    );
  }
  return out;
}

/**
 * Findings for answered rows whose answer carries no citable source (§3.3):
 * every answer must be cited. Only stored citations count (a written source
 * with an http(s) URL, or an inferred basis flagged inferred: true); bare
 * rule-document titles do not. A silence must also be explained by at least
 * one citable source on its answer items, or `authoring_silence_uncited`.
 * @param {Array<{target?: string, value?: unknown, sources?: unknown[]}>} items Checklist items.
 * @returns {AuthoringFinding[]}
 */
export function answerCitationFindings(items) {
  const list = Array.isArray(items) ? items : [];
  /** @type {Map<string, {answered: boolean, cited: boolean, certainty: string, tolerance: string}>} */
  const rows = new Map();
  for (const item of list) {
    const at = answerTarget(item);
    if (at === null) continue;
    if (!rows.has(at.qid)) rows.set(at.qid, { answered: false, cited: false, certainty: '', tolerance: '' });
    const row = rows.get(at.qid);
    if (at.field === 'answer_text') {
      if (String(item?.value ?? '').trim() !== '') row.answered = true;
    } else if (at.field === 'option_ids') {
      if (Array.isArray(item?.value) && item.value.length > 0) row.answered = true;
    } else if (at.field === 'certainty') {
      row.certainty = String(item?.value ?? '').trim();
    } else if (at.field === 'tolerance') {
      row.tolerance = String(item?.value ?? '').trim();
    } else if (!ANSWER_EVIDENCE_FIELDS.has(at.field)) {
      continue;
    }
    if (ANSWER_EVIDENCE_FIELDS.has(at.field) && Array.isArray(item?.sources) && item.sources.some(isCitableSource)) {
      row.cited = true;
    }
  }
  const out = [];
  for (const [qid, row] of rows) {
    if (row.cited) continue;
    if (row.answered) {
      out.push(
        finding(
          'authoring_answer_uncited',
          `answer:${qid}:answer_text`,
          'error',
          `question ${qid} has an answer but no citation; every answered row must carry at least one citable source on its answer items (answer_text or option_ids).`,
        ),
      );
    } else if (silenceKind(row.certainty, row.tolerance) !== null) {
      const kind = silenceKind(row.certainty, row.tolerance);
      out.push(
        finding(
          'authoring_silence_uncited',
          `answer:${qid}:answer_text`,
          'error',
          `question ${qid} is recorded as a ${kind} silence (${row.certainty} + ${row.tolerance}) but has no citation; every silence must carry at least one citable source on its answer items (answer_text or option_ids) explaining why the tradition is silent.`,
        ),
      );
    }
  }
  return out;
}

/**
 * Findings for answers whose stated certainty exceeds what their citations can
 * support (§3.3 certainty caps). Primary or settled-scholarship evidence allows
 * Certain; a credible secondary source or an inferred basis allows Pretty Sure
 * (inferences may be Not Sure, Leaning or Pretty Sure by how strongly the
 * context supports them — never Certain); contested evidence allows Leaning.
 * Not Sure is always below the cap. A silence is
 * judged too: a hostile silence states Certain (Opposed) and needs primary or
 * strong_secondary evidence; an apathetic silence states Not Sure and never
 * trips the cap. Answers and silences without a citable source are reported by
 * the citation rules instead.
 * @param {Array<{target?: string, value?: unknown, sources?: unknown[]}>} items Checklist items.
 * @returns {AuthoringFinding[]}
 */
export function answerCertaintyCapFindings(items) {
  const list = Array.isArray(items) ? items : [];
  /** @type {Map<string, {answered: boolean, sources: unknown[], certainty: unknown, tolerance: unknown, raw: string}>} */
  const rows = new Map();
  for (const item of list) {
    const at = answerTarget(item);
    if (at === null) continue;
    if (!rows.has(at.qid)) rows.set(at.qid, { answered: false, sources: [], certainty: undefined, tolerance: undefined, raw: '' });
    const row = rows.get(at.qid);
    if (at.field === 'answer_text') {
      if (String(item?.value ?? '').trim() !== '') row.answered = true;
    } else if (at.field === 'option_ids') {
      if (Array.isArray(item?.value) && item.value.length > 0) row.answered = true;
    } else if (at.field === 'certainty') {
      row.certainty = item?.value;
      row.raw = item?.raw ?? '';
    } else if (at.field === 'tolerance') {
      row.tolerance = item?.value;
    }
    if (
      ANSWER_EVIDENCE_FIELDS.has(at.field) &&
      Array.isArray(item?.sources)
    ) {
      for (const source of item.sources) if (isCitableSource(source)) row.sources.push(source);
    }
  }
  const out = [];
  for (const [qid, row] of rows) {
    const silent = !row.answered && silenceKind(row.certainty, row.tolerance) !== null;
    if (!row.answered && !silent) continue;
    const cap = certaintyCapFor(row.sources);
    if (cap === null) continue;
    if (typeof row.certainty !== 'string' || !CERTAINTY_ORDER.includes(row.certainty)) continue;
    // CERTAINTY_ORDER runs from firmest to weakest, so a smaller index is stricter.
    if (CERTAINTY_ORDER.indexOf(row.certainty) >= CERTAINTY_ORDER.indexOf(cap)) continue;
    const strengths = [...new Set(row.sources.map((source) => sourceStrengthOf(source)))].join(', ');
    out.push(
      finding(
        'authoring_certainty_cap',
        `answer:${qid}:certainty`,
        'error',
        `question ${qid} states certainty "${row.certainty}" but its evidence (${strengths}) supports at most "${cap}"; lower the certainty or cite stronger evidence.`,
      ),
    );
  }
  return out;
}

/**
 * Rebuild the proposed post-state of a denomination checklist and run the
 * denomination checks. Family membership is skipped here (the checklist does
 * not carry the family list); apply preflight checks it against the admin
 * record. Every answered row must cite its answer, citations never sit on
 * certainty/tolerance items, and split views need evidence on the answer's
 * items (§3.2, §3.3).
 * @param {Array<{target: string, value: unknown, sources?: unknown[]}>} items
 * @returns {AuthoringFinding[]}
 */
export function checkDenominationItems(items) {
  const list = Array.isArray(items) ? items : [];
  const profile = {};
  const answers = new Map();
  const citedQuestions = new Set();
  for (const item of list) {
    const target = String(item?.target ?? '');
    const parts = target.split(':');
    if (parts[0] === 'denomination' && parts.length === 2) {
      profile[parts[1]] = item.value;
      continue;
    }
    if (parts[0] === 'answer' && parts.length === 3) {
      const qid = parts[1];
      const field = parts[2];
      if (!answers.has(qid)) {
        answers.set(qid, { question_id: qid, answer_text: '', certainty: '', tolerance: '', option_ids: [] });
      }
      const row = answers.get(qid);
      if (field === 'option_ids') row.option_ids = Array.isArray(item.value) ? item.value.map(String) : [];
      else row[field] = typeof item.value === 'string' ? item.value : item.value ?? '';
      if (ANSWER_EVIDENCE_FIELDS.has(field) && Array.isArray(item.sources) && item.sources.some(isCitableSource)) {
        citedQuestions.add(qid);
      }
    }
  }
  const out = checkDenominationState({
    denomination: profile,
    answers: [...answers.values()],
    families: null,
  });
  for (const item of list) {
    const at = answerTarget(item);
    if (at === null || at.field !== 'option_ids') continue;
    const ids = Array.isArray(item.value) ? item.value : [];
    if (ids.length > 1 && !citedQuestions.has(at.qid)) {
      out.push(
        finding(
          'authoring_split_evidence',
          `answer:${at.qid}:option_ids`,
          'error',
          `question ${at.qid} selects ${ids.length} options (a split view) but answers no evidence; every split must carry sources.`,
        ),
      );
    }
  }
  out.push(
    ...answerLabelCitationFindings(list),
    ...answerCitationFindings(list),
    ...answerCertaintyCapFindings(list),
  );
  return out;
}

/**
 * Denomination findings computable from the checklist items themselves (used
 * at save time). Cross-field rules — family membership, silence pairs,
 * answered completeness, members on an inactive row, active rows needing a
 * description — need the record and run in the apply preflight. The answer
 * citation rules (§3.3) are computed here so a worker learns about an uncited
 * answer or a citation on certainty/tolerance as soon as the checklist is saved.
 * @param {Array<{target: string, value: unknown, sources?: unknown[]}>} items
 * @returns {AuthoringFinding[]}
 */
export function checkDenominationItemFindings(items) {
  const out = [];
  const list = Array.isArray(items) ? items : [];
  out.push(
    ...answerLabelCitationFindings(list),
    ...answerCitationFindings(list),
    ...answerCertaintyCapFindings(list),
  );
  for (const item of list) {
    const target = String(item?.target ?? '');
    const parts = target.split(':');
    if (parts[0] === 'denomination' && parts.length === 2) {
      const field = parts[1];
      if (field === 'founded_year') {
        const err = foundedYearError(item?.value);
        if (err !== null) out.push(finding('authoring_founded_year_format', target, 'error', err));
      } else if (field === 'region_origin') {
        const region = String(item?.value ?? '').trim();
        if (region !== '') {
          const words = countWords(region);
          if (words < 1 || words > AUTHORING_LIMITS.regionMaxWords) {
            out.push(
              finding(
                'authoring_region_words',
                target,
                'error',
                `region_origin ${JSON.stringify(region)} is ${words} words; use 1–${AUTHORING_LIMITS.regionMaxWords} words.`,
              ),
            );
          }
        }
      } else if (field === 'description') {
        textFindings(out, target, item?.value, 'description', 'denomination description');
      } else if (field === 'est_members_global') {
        const members = item?.value;
        if (members !== null && members !== undefined && String(members).trim() !== '') {
          const num = typeof members === 'number' ? members : Number(String(members).trim());
          if (!Number.isFinite(num) || num < 0) {
            out.push(
              finding(
                'authoring_members_value',
                target,
                'error',
                `est_members_global ${JSON.stringify(members)} is not a number; enter a single non-negative number (ranges are not supported by the admin API yet).`,
              ),
            );
          }
        }
      }
    } else if (parts[0] === 'answer' && parts.length === 3) {
      const field = parts[2];
      const value = item?.value;
      if (field === 'certainty' || field === 'tolerance') {
        const text = String(value ?? '').trim();
        if (text === '') continue;
        const allowed = field === 'certainty' ? CERTAINTY_LABELS : TOLERANCE_LABELS;
        if (!allowed.includes(text)) {
          out.push(
            finding(
              `${field}_allowed`,
              target,
              'error',
              `unknown ${field} ${JSON.stringify(text)}; allowed: ${allowed.join(', ')}.`,
            ),
          );
        }
      } else if (field === 'answer_text') {
        textFindings(out, target, value, 'answer_text', 'answer text');
      }
    }
  }
  return out;
}

/**
 * Run the automatic authoring checks for a checklist's phase from its items
 * alone (save time — no admin record needed, so the checklist may be partial
 * and cross-field rules are left to the apply preflight).
 * @param {string} phase `question-content` | `question-hidden` | `denomination-data`.
 * @param {Array<object>} items Normalized checklist items.
 * @returns {AuthoringFinding[]}
 */
export function checkAuthoringItems(phase, items) {
  if (phase === 'question-content') {
    return checkQuestionContentState(stateFromQuestionContentItems(items), { complete: false });
  }
  if (phase === 'question-hidden') return checkHiddenItems(items);
  if (phase === 'denomination-data') return checkDenominationItemFindings(items);
  return [];
}
