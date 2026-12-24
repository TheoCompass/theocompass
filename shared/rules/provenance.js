import { fail, preview } from './text.js';
export const SOURCE_TABLES = Object.freeze([
  'denominations',
  'denomination_answers',
  'questions',
  'answer_options',
  'answer_scoring',
  'hidden_dimensions',
]);
const SOURCE_FIELDS = Object.freeze({
  denomination_answers: Object.freeze(['answer']),
});
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
export function isIsoDate(text) {
  if (!ISO_DATE.test(text) && !ISO_DATE_TIME.test(text)) return false;
  const time = Date.parse(text);
  if (!Number.isFinite(time)) return false;
  if (ISO_DATE.test(text)) {
    return new Date(time).toISOString().slice(0, 10) === text;
  }
  return true;
}
export function isHttpUrl(text) {
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
export const SOURCE_DESCRIPTION_MIN_WORDS = 15;
export const SOURCE_DESCRIPTION_MAX_WORDS = 25;
export function sourceDescriptionWordCount(text) {
  return String(text ?? '').trim().split(/\s+/).filter(Boolean).length;
}
export function isValidSourceDescription(text) {
  if (typeof text !== 'string') return false;
  if (text.trim() === '') return false;
  const count = sourceDescriptionWordCount(text);
  return count >= SOURCE_DESCRIPTION_MIN_WORDS && count <= SOURCE_DESCRIPTION_MAX_WORDS;
}
export const SOURCE_STRENGTHS = Object.freeze([
  'primary',
  'strong_secondary',
  'secondary',
  'contested',
  'inferred',
]);
export const SOURCE_STRENGTH_LABELS = Object.freeze({
  primary: 'Primary (official denominational document)',
  strong_secondary: 'Strong secondary (scholarship settled)',
  secondary: 'Credible secondary',
  contested: 'Contested secondary',
  inferred: 'Inferred (no written source)',
});
export const CERTAINTY_ORDER = Object.freeze(['Certain', 'Pretty Sure', 'Leaning', 'Not Sure']);
export function isSourceStrength(value) {
  return typeof value === 'string' && SOURCE_STRENGTHS.includes(value);
}
export function sourceStrengthOf(source) {
  if (source === null || typeof source !== 'object') return null;
  if (source.inferred === true || source.is_inferred === true || source.is_inferred === 1) {
    return 'inferred';
  }
  const raw = source.source_strength ?? source.strength;
  return isSourceStrength(raw) ? raw : null;
}
export function certaintyCapFor(sources) {
  const rank = { Leaning: 1, 'Pretty Sure': 2, Certain: 3 };
  let best = null;
  for (const source of sources ?? []) {
    if (!isCitableSource(source)) continue;
    const strength = sourceStrengthOf(source);
    if (strength === null) continue;
    let cap;
    if (strength === 'primary' || strength === 'strong_secondary') cap = 'Certain';
    else if (strength === 'secondary' || strength === 'inferred') cap = 'Pretty Sure';
    else cap = 'Leaning';
    if (best === null || rank[cap] > rank[best]) best = cap;
  }
  return best;
}
export function validateSourceRef(ref, context) {
  const row = Number.isInteger(context?.row) && context?.row > 0 ? context.row : 1;
  const errors = [];
  const warnings = [];
  if (ref === null || typeof ref !== 'object' || Array.isArray(ref)) {
    errors.push(fail(row, 'source_ref', 'source_ref_shape', 'a source reference must be an object'));
    return { ok: false, errors, warnings };
  }
  const table = ref.table_name;
  if (typeof table !== 'string' || table.trim() === '') {
    errors.push(fail(row, 'table_name', 'source_ref_table', 'the table name is empty'));
  } else if (!SOURCE_TABLES.includes(table)) {
    errors.push(
      fail(
        row,
        'table_name',
        'source_ref_table',
        preview(table, 40) + ' is not one of ' + SOURCE_TABLES.join(', '),
      ),
    );
  }
  const rowId = ref.row_id;
  if (typeof rowId !== 'string' || rowId.trim() === '') {
    errors.push(fail(row, 'row_id', 'source_ref_row', 'the row id is empty'));
  }
  const citation = ref.citation_text;
  if (typeof citation !== 'string' || citation.trim() === '') {
    errors.push(fail(row, 'citation_text', 'source_ref_citation', 'the citation text is empty'));
  }
  if (ref.field_name !== null && ref.field_name !== undefined) {
    if (typeof ref.field_name !== 'string') {
      errors.push(fail(row, 'field_name', 'source_ref_field', 'the field name must be text or null'));
    } else if (ref.field_name.trim() === '') {
      errors.push(
        fail(row, 'field_name', 'source_ref_field', 'the field name is empty; use null for the whole row'),
      );
    }
  }
  const allowedFields = SOURCE_FIELDS[table];
  if (
    allowedFields &&
    typeof ref.field_name === 'string' &&
    ref.field_name.trim() !== '' &&
    !allowedFields.includes(ref.field_name)
  ) {
    errors.push(
      fail(
        row,
        'field_name',
        'source_ref_field',
        preview(ref.field_name, 40) +
          ' is not one of ' +
          allowedFields.join(', ') +
          ' for ' +
          table,
      ),
    );
  }
  if (ref.url !== null && ref.url !== undefined && String(ref.url).trim() !== '') {
    if (typeof ref.url !== 'string' || !isHttpUrl(ref.url)) {
      errors.push(fail(row, 'url', 'source_ref_url', preview(ref.url, 40) + ' is not an http(s) URL'));
    }
  }
  if (
    ref.retrieved_at !== null &&
    ref.retrieved_at !== undefined &&
    String(ref.retrieved_at).trim() !== ''
  ) {
    if (typeof ref.retrieved_at !== 'string' || !isIsoDate(ref.retrieved_at)) {
      errors.push(
        fail(
          row,
          'retrieved_at',
          'source_ref_date',
          preview(ref.retrieved_at, 24) + ' is not an ISO date (YYYY-MM-DD)',
        ),
      );
    }
  }
  const inferred = ref.is_inferred;
  if (
    inferred !== null &&
    inferred !== undefined &&
    inferred !== true &&
    inferred !== false &&
    inferred !== 0 &&
    inferred !== 1
  ) {
    errors.push(
      fail(row, 'is_inferred', 'source_ref_inferred', 'is_inferred must be true or false'),
    );
  } else if (
    (inferred === true || inferred === 1) &&
    ref.url !== null &&
    ref.url !== undefined &&
    String(ref.url).trim() !== ''
  ) {
    errors.push(
      fail(
        row,
        'url',
        'source_ref_inferred_url',
        'an inferred reference has no written source, so its URL must be empty',
      ),
    );
  }
  const strength = ref.source_strength;
  if (strength !== null && strength !== undefined && String(strength).trim() !== '') {
    if (!isSourceStrength(strength)) {
      errors.push(
        fail(
          row,
          'source_strength',
          'source_ref_strength',
          preview(strength, 40) + ' is not one of ' + SOURCE_STRENGTHS.join(', '),
        ),
      );
    }
  }
  const inferredFlag = inferred === true || inferred === 1;
  if (isSourceStrength(strength)) {
    if (inferredFlag && strength !== 'inferred') {
      errors.push(
        fail(
          row,
          'source_strength',
          'source_ref_strength_inferred',
          'an inferred reference has no written source, so its source_strength must be inferred',
        ),
      );
    }
    if (!inferredFlag && strength === 'inferred') {
      errors.push(
        fail(
          row,
          'source_strength',
          'source_ref_strength_written',
          'source_strength inferred is reserved for references flagged is_inferred',
        ),
      );
    }
  }
  const description = ref.description;
  if (description !== null && description !== undefined) {
    if (typeof description !== 'string') {
      errors.push(
        fail(row, 'description', 'source_ref_description', 'a source description must be text'),
      );
    } else if (description.trim() !== '') {
      const count = sourceDescriptionWordCount(description);
      if (count < SOURCE_DESCRIPTION_MIN_WORDS || count > SOURCE_DESCRIPTION_MAX_WORDS) {
        errors.push(
          fail(
            row,
            'description',
            'source_ref_description',
            preview(description, 60) +
              ` is ${count} words; a source description must be ${SOURCE_DESCRIPTION_MIN_WORDS}-${SOURCE_DESCRIPTION_MAX_WORDS} words explaining what the source says about this answer`,
          ),
        );
      }
    }
  }
  return { ok: errors.length === 0, errors, warnings };
}
export function isCitableSource(source) {
  if (source === null || typeof source !== 'object' || Array.isArray(source)) return false;
  const url = typeof source.url === 'string' ? source.url.trim() : '';
  if (source.inferred === true) {
    return url === '' && typeof source.title === 'string' && source.title.trim() !== '';
  }
  return /^https?:\/\//i.test(url);
}
