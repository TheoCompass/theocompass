import { familyError } from './families.js';
import { CERTAINTY_LABELS, TOLERANCE_LABELS, isActive } from './labels.js';
import { isCitableSource } from './provenance.js';
import { AUTHORING_LIMITS, countWords, finding, textFindings } from './authoring-text.js';
import {
  answerTarget,
  citationFindings,
  silenceKind,
} from './authoring-citations.js';
export function foundedYearError(raw) {
  const text = String(raw ?? '').trim();
  if (text === '') return null;
  const part = '(?:c\\.\\s?)?\\d{1,4}(?:\\s*–\\s*(?:c\\.\\s?)?\\d{1,4})?';
  const pattern = new RegExp(`^${part}(?:\\s*;\\s*${part})*$`);
  if (pattern.test(text)) return null;
  return `founded_year ${JSON.stringify(text)} is not in a canonical form; use e.g. "c. 1534", "1534–1540" (en dash) or "1054; 1204".`;
}
function regionWordsError(region) {
  if (region === '') return null;
  const words = countWords(region);
  if (words >= 1 && words <= AUTHORING_LIMITS.regionMaxWords) return null;
  return `region_origin ${JSON.stringify(region)} is ${words} words; use 1–${AUTHORING_LIMITS.regionMaxWords} words.`;
}
function membersValueError(members) {
  if (members === null || members === undefined || String(members).trim() === '') return null;
  const num = typeof members === 'number' ? members : Number(String(members).trim());
  if (Number.isFinite(num) && num >= 0) return null;
  return `est_members_global ${JSON.stringify(members)} is not a number; enter a single non-negative number (ranges are not supported by the admin API yet).`;
}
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
  const regionError = regionWordsError(region);
  if (regionError !== null) out.push(finding('authoring_region_words', 'denomination:region_origin', 'error', regionError));
  const active = isActive(d.is_active);
  const description = String(d.description ?? '');
  if (active && description.trim() === '') {
    out.push(finding('active_description_empty', 'denomination:description', 'error', 'row is active but Description is empty.'));
  }
  textFindings(out, 'denomination:description', description, 'description', 'denomination description');
  const members = d.est_members_global;
  if (members !== null && members !== undefined && String(members).trim() !== '') {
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
    const membersError = membersValueError(members);
    if (membersError !== null) {
      out.push(finding('authoring_members_value', 'denomination:est_members_global', 'error', membersError));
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
      if ((field === 'answer_text' || field === 'option_ids') && Array.isArray(item.sources) && item.sources.some(isCitableSource)) {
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
  out.push(...citationFindings(list));
  return out;
}
export function checkDenominationItemFindings(items) {
  const out = [];
  const list = Array.isArray(items) ? items : [];
  out.push(...citationFindings(list));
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
        const err = regionWordsError(region);
        if (err !== null) out.push(finding('authoring_region_words', target, 'error', err));
      } else if (field === 'description') {
        textFindings(out, target, item?.value, 'description', 'denomination description');
      } else if (field === 'est_members_global') {
        const err = membersValueError(item?.value);
        if (err !== null) out.push(finding('authoring_members_value', target, 'error', err));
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
