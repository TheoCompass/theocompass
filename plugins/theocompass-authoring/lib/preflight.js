/**
 * Apply-time preflight: run the shared authoring checks (shared/rules/authoring.js)
 * over the state the approved items would produce, and return only findings that
 * concern the items being changed. Pre-existing problems on untouched targets do
 * not block an unrelated apply; an apply that would create or keep a violation
 * on its own targets does.
 *
 * Pure: receives the admin record and the planner output; no I/O.
 *
 * @module theocompass-authoring/preflight
 */

import {
  answerCertaintyCapFindings,
  checkDenominationState,
  checkHiddenState,
  checkQuestionContentState,
  silenceKind,
} from '../../../shared/rules/authoring.js';
import { AXIS_KEYS } from '../../../shared/rules/labels.js';
import { isCitableSource } from '../../../shared/rules/provenance.js';
import { scopeQuestions } from './apply.js';

/**
 * @param {object} input
 * @param {string} input.phase Task phase.
 * @param {object} input.record Admin GET record/data.
 * @param {object} input.plan Planner result (`ok: true`).
 * @param {Array<{target: string, sources?: unknown[]}>} input.changeItems Approved change items.
 * @param {Array<{target: string, sources?: unknown[]}>} [input.allItems] Every review item (split evidence).
 * @param {string} [input.scope] Denomination scope.
 * @returns {Array<{rule: string, target: string, severity: string, message: string}>}
 */
export function preflightPlan({ phase, record, plan, changeItems, allItems = [], scope = 'all' }) {
  if (!plan || plan.ok !== true) return [];
  const changed = new Map();
  for (const item of changeItems) changed.set(String(item.target).toLowerCase(), item);

  let findings = [];
  /** @param {{target: string}} f @returns {boolean} */
  let relevant = (f) => f.target === 'options' || changed.has(String(f.target).toLowerCase());

  if (phase === 'question-content') {
    const body = plan.body ?? {};
    findings = checkQuestionContentState({
      full_text: body.full_text ?? record?.full_text ?? '',
      options: Array.isArray(body.options) ? body.options : [],
    });
  } else if (phase === 'question-hidden') {
    const requests = Array.isArray(plan.requests) ? plan.requests : [];
    const scoring = requests.find((r) => String(r.path).endsWith('/scoring'))?.body?.options ?? {};
    const hidden = requests.find((r) => String(r.path).endsWith('/hidden'))?.body?.axes ?? {};
    const recordOptions = Array.isArray(record?.options) ? record.options : [];
    findings = checkHiddenState(
      {
        options: recordOptions.map((option) => ({ id: option.id, scoring: scoring[option.id] ?? {} })),
        hidden_dimensions: hidden,
      },
      { optionIds: recordOptions.map((option) => option.id) },
    );
    const changedAxes = new Set();
    for (const item of changeItems) {
      const [head, rawAxis] = String(item.target).split(':');
      if (head === 'axis' && rawAxis) {
        changedAxes.add(AXIS_KEYS.find((axis) => axis.toLowerCase() === rawAxis.toLowerCase()) ?? rawAxis);
      }
    }
    relevant = (f) => {
      if (f.target === 'options') return true;
      const [head, rawAxis] = String(f.target).split(':');
      if (head !== 'axis') return false;
      const axis = AXIS_KEYS.find((key) => key.toLowerCase() === String(rawAxis).toLowerCase()) ?? rawAxis;
      return changedAxes.has(axis);
    };
  } else if (phase === 'denomination-data') {
    const body = plan.body ?? {};
    const { answers: bodyAnswers, ...profile } = body;
    const den = { ...(record?.denomination ?? {}), ...profile };
    const questions = Array.isArray(record?.questions) ? record.questions : [];
    const scopeIds = new Set(scopeQuestions(questions, scope).map((q) => q.id));
    const rows = Array.isArray(bodyAnswers) ? bodyAnswers : Array.isArray(record?.answers) ? record.answers : [];
    const answers = scope === 'metadata' ? [] : rows.filter((a) => scopeIds.size === 0 || scopeIds.has(a.question_id));
    findings = checkDenominationState({
      denomination: den,
      answers,
      questions,
      families: record?.families ?? null,
    });
    // Certainty caps (§3.3) apply to answered rows and to silences: a hostile
    // silence states Certain and needs primary/strong_secondary evidence.
    findings.push(...answerCertaintyCapFindings(allItems));

    // Citations attach to the answer's items only (§3.3): certainty and
    // tolerance items never supply evidence, and a bare rule-document title is
    // not a stored citation.
    const citableSourcesFor = (qid) =>
      allItems
        .filter((it) => {
          const p = String(it?.target ?? '').split(':');
          return p[0] === 'answer' && p.length === 3 && p[1] === qid && (p[2] === 'answer_text' || p[2] === 'option_ids');
        })
        .reduce((sum, it) => sum + (Array.isArray(it.sources) ? it.sources.filter(isCitableSource).length : 0), 0);

    // Split views need evidence on the answer's items (§3.2).
    for (const item of changeItems) {
      const parts = String(item.target).split(':');
      if (parts[0] !== 'answer' || parts.length !== 3 || parts[2] !== 'option_ids') continue;
      if (!Array.isArray(item.value) || item.value.length <= 1) continue;
      const qid = parts[1];
      if (citableSourcesFor(qid) === 0) {
        findings.push({
          rule: 'authoring_split_evidence',
          target: `answer:${qid}:option_ids`,
          severity: 'error',
          message: `question ${qid} selects ${item.value.length} options (a split view) but answers no evidence; every split must carry sources.`,
        });
      }
    }

    // Every answered row must be cited (§3.3). Checked for the questions this
    // apply touches; untouched rows are the concern of their own review.
    const plannedAnswers = Array.isArray(bodyAnswers) ? bodyAnswers : [];
    const plannedByQuestion = new Map(plannedAnswers.map((answer) => [answer.question_id, answer]));
    const checkedQuestions = new Set();
    for (const item of changeItems) {
      const parts = String(item.target).split(':');
      if (parts[0] !== 'answer' || parts.length !== 3) continue;
      const qid = parts[1];
      if (checkedQuestions.has(qid)) continue;
      checkedQuestions.add(qid);
      const planned = plannedByQuestion.get(qid) ?? rows.find((answer) => answer.question_id === qid);
      const answered =
        String(planned?.answer_text ?? '').trim() !== '' ||
        (Array.isArray(planned?.option_ids) && planned.option_ids.length > 0);
      if (!answered) {
        // A silence must be explained by a source too; an unfinished row (no
        // answer and no labels) is still ignored here.
        const kind = silenceKind(planned?.certainty, planned?.tolerance);
        if (kind === null) continue;
        if (citableSourcesFor(qid) === 0) {
          findings.push({
            rule: 'authoring_silence_uncited',
            target: `answer:${qid}:answer_text`,
            severity: 'error',
            message: `question ${qid} is recorded as a ${kind} silence (${planned.certainty} + ${planned.tolerance}) but has no citation; every silence must carry at least one citable source on its answer items (answer_text or option_ids) explaining why the tradition is silent.`,
          });
        }
        continue;
      }
      if (citableSourcesFor(qid) === 0) {
        findings.push({
          rule: 'authoring_answer_uncited',
          target: `answer:${qid}:answer_text`,
          severity: 'error',
          message: `question ${qid} has an answer but no citation; every answered row must carry at least one citable source on its answer items (answer_text or option_ids).`,
        });
      }
    }

    const profileChanged = changeItems.some((item) => String(item.target).startsWith('denomination:'));
    const changedQuestions = new Set(
      changeItems
        .map((item) => String(item.target).split(':'))
        .filter((parts) => parts[0] === 'answer' && parts.length === 3)
        .map((parts) => parts[1]),
    );
    relevant = (f) => {
      const target = String(f.target);
      if (target === 'options') return true;
      if (target.startsWith('denomination:')) return profileChanged;
      const parts = target.split(':');
      if (parts[0] === 'answer') return changedQuestions.has(parts[1]);
      return true;
    };
  }

  return findings.filter((f) => f.severity === 'error' && relevant(f));
}
