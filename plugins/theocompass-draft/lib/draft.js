export const DRAFT_INSTRUCTION =
  'Return ONLY a JSON object with two arrays: answers (objects with question_id, certainty, tolerance, answer_text) and family (one of the allowed families). Include exactly one answer for every requested question id, with no duplicates. Do not include any prose, markdown, or explanation.';
export class ToolArgsError extends Error {
  constructor(violations) {
    super(`invalid arguments: ${violations.join('; ')}`);
    this.name = 'ToolArgsError';
    this.code = 'INVALID_ARGS';
    this.violations = violations;
  }
}
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function readString(value, name, violations) {
  if (typeof value !== 'string' || value.trim() === '') {
    violations.push(`${name}: expected a non-empty string`);
    return '';
  }
  return value.trim();
}
function readStringArray(value, name, violations) {
  if (!Array.isArray(value)) {
    violations.push(`${name}: expected an array of strings`);
    return [];
  }
  if (value.length === 0) {
    violations.push(`${name}: must contain at least one value`);
    return [];
  }
  const output = [];
  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    if (typeof item !== 'string' || item.trim() === '') {
      violations.push(`${name}[${index}]: expected a non-empty string`);
      continue;
    }
    output.push(item.trim());
  }
  return output;
}
export function validateDraftArgs(raw) {
  if (!isPlainObject(raw)) throw new ToolArgsError(['<root>: expected an object']);
  const violations = [];
  const denominationName = readString(raw.denominationName, 'denominationName', violations);
  const questionIds = readStringArray(raw.questionIds, 'questionIds', violations);
  const allowedFamilies = readStringArray(raw.allowedFamilies, 'allowedFamilies', violations);
  const allowedCertainty = readStringArray(raw.allowedCertainty, 'allowedCertainty', violations);
  const allowedTolerance = readStringArray(raw.allowedTolerance, 'allowedTolerance', violations);
  if (violations.length > 0) throw new ToolArgsError(violations);
  return {
    denominationName,
    questionIds,
    allowedFamilies,
    allowedCertainty,
    allowedTolerance,
  };
}
export function buildSystemPrompt(input) {
  return [
    'You are drafting a TheoCompass denomination.',
    `Denomination name: ${JSON.stringify(input.denominationName)}`,
    `Question ids: ${JSON.stringify(input.questionIds)}`,
    `Allowed families: ${JSON.stringify(input.allowedFamilies)}`,
    `Allowed certainty values: ${JSON.stringify(input.allowedCertainty)}`,
    `Allowed tolerance values: ${JSON.stringify(input.allowedTolerance)}`,
    '',
    'Draft exactly one answer for every question id listed above, and no answer for any other id. Each answer object must contain question_id, certainty, tolerance, and answer_text. Use one of the allowed certainty and tolerance values exactly.',
    '',
    DRAFT_INSTRUCTION,
  ].join('\n');
}
export function parseDraftResponse(rawText, input) {
  const raw = typeof rawText === 'string' ? rawText : '';
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'parse_failed', raw };
  }
  return validateParsedDraft(parsed, input);
}
export function validateParsedDraft(parsed, input) {
  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      draft: {},
      violations: ['<root>: expected a JSON object'],
    };
  }
  const violations = [];
  const questionIds = new Set(input.questionIds);
  const families = new Set(input.allowedFamilies);
  const certainty = new Set(input.allowedCertainty);
  const tolerance = new Set(input.allowedTolerance);
  const answerIndexesByQuestionId = new Map();
  if (!Array.isArray(parsed.answers)) {
    violations.push('answers: expected an array');
  } else if (parsed.answers.length === 0) {
    violations.push('answers: expected at least one answer');
  } else {
    parsed.answers.forEach((answer, index) => {
      if (!isPlainObject(answer)) {
        violations.push(`answers[${index}]: expected an object`);
        return;
      }
      if (typeof answer.question_id !== 'string' || answer.question_id.trim() === '') {
        violations.push(`answers[${index}].question_id: expected a non-empty string`);
      } else if (!questionIds.has(answer.question_id)) {
        violations.push(
          `answers[${index}].question_id: ${JSON.stringify(answer.question_id)} is not in questionIds`,
        );
      } else {
        const answerIndexes = answerIndexesByQuestionId.get(answer.question_id) ?? [];
        answerIndexes.push(index);
        answerIndexesByQuestionId.set(answer.question_id, answerIndexes);
      }
      if (typeof answer.certainty !== 'string' || answer.certainty.trim() === '') {
        violations.push(`answers[${index}].certainty: expected a non-empty string`);
      } else if (!certainty.has(answer.certainty)) {
        violations.push(
          `answers[${index}].certainty: ${JSON.stringify(answer.certainty)} is not in allowedCertainty`,
        );
      }
      if (typeof answer.tolerance !== 'string' || answer.tolerance.trim() === '') {
        violations.push(`answers[${index}].tolerance: expected a non-empty string`);
      } else if (!tolerance.has(answer.tolerance)) {
        violations.push(
          `answers[${index}].tolerance: ${JSON.stringify(answer.tolerance)} is not in allowedTolerance`,
        );
      }
      if (typeof answer.answer_text !== 'string' || answer.answer_text.trim() === '') {
        violations.push(`answers[${index}].answer_text: expected a non-empty string`);
      }
    });
  }
  if (Array.isArray(parsed.answers)) {
    const seenQuestionIds = new Set();
    input.questionIds.forEach((questionId) => {
      if (seenQuestionIds.has(questionId)) return;
      seenQuestionIds.add(questionId);
      const answerIndexes = answerIndexesByQuestionId.get(questionId) ?? [];
      if (answerIndexes.length === 0) {
        violations.push(
          `answers: missing an answer for question_id ${JSON.stringify(questionId)}`,
        );
      } else if (answerIndexes.length > 1) {
        const locations = answerIndexes
          .map((answerIndex) => `answers[${answerIndex}]`)
          .join(', ');
        violations.push(
          `answers: question_id ${JSON.stringify(questionId)} appears ${answerIndexes.length} times (${locations}); exactly one answer is required`,
        );
      }
    });
  }
  if (typeof parsed.family !== 'string' || parsed.family.trim() === '') {
    violations.push('family: expected a non-empty string');
  } else if (!families.has(parsed.family)) {
    violations.push(`family: ${JSON.stringify(parsed.family)} is not in allowedFamilies`);
  }
  return { ok: violations.length === 0, draft: parsed, violations };
}
