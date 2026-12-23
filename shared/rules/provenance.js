/**
 * The provenance rule: what counts as a usable source reference.
 *
 * One definition, imported by the Worker's endpoints, the admin editors and
 * (when they land) the public data page, so the three surfaces agree on what a
 * citation is. The table list lives here too: a reference that points at a
 * table the site does not publish is a data error, not a display choice.
 *
 * @module @theocompass/rules/provenance
 */

import { fail, preview } from './text.js';

/**
 * The tables a source reference may point at. These are the tables the admin
 * surfaces can edit; a citation on anything else would be invisible to every
 * screen that renders provenance.
 */
export const SOURCE_TABLES = Object.freeze([
  'denominations',
  'denomination_answers',
  'questions',
  'answer_options',
  'answer_scoring',
  'hidden_dimensions',
]);

/**
 * The datum fields a table's citations may name. A table that is not listed
 * accepts any field name; denomination_answers is listed because its citations
 * belong to the answer alone: certainty and tolerance are judgments about the
 * answer and are not cited separately, so only `answer` is accepted.
 */
const SOURCE_FIELDS = Object.freeze({
  denomination_answers: Object.freeze(['answer']),
});

/** ISO 8601 date or date-time, the only two shapes retrieved_at accepts. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Whether a string is an ISO date or date-time that names a real day.
 *
 * @param {string} text Candidate value.
 * @returns {boolean} True when it parses and round-trips the same calendar day.
 */
export function isIsoDate(text) {
  if (!ISO_DATE.test(text) && !ISO_DATE_TIME.test(text)) return false;
  const time = Date.parse(text);
  if (!Number.isFinite(time)) return false;
  if (ISO_DATE.test(text)) {
    // Date.parse('2026-02-31') rolls over to March; reject the rollover.
    return new Date(time).toISOString().slice(0, 10) === text;
  }
  return true;
}

/** Whether a string is an http(s) URL. */
export function isHttpUrl(text) {
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Word limits for the short note attached to every citation. */
export const SOURCE_DESCRIPTION_MIN_WORDS = 15;
export const SOURCE_DESCRIPTION_MAX_WORDS = 25;

/**
 * Word count used for source descriptions (whitespace-delimited).
 * @param {unknown} text Candidate description.
 * @returns {number} Number of words.
 */
export function sourceDescriptionWordCount(text) {
  return String(text ?? '').trim().split(/\s+/).filter(Boolean).length;
}

/**
 * A source description is a 15-25 word note explaining what this source says
 * about this answer (or why the answer is inferred). Empty is treated as
 * absent, not valid, so callers can tell the two apart.
 * @param {unknown} text Candidate description.
 * @returns {boolean} True when non-empty and within the word range.
 */
export function isValidSourceDescription(text) {
  if (typeof text !== 'string') return false;
  if (text.trim() === '') return false;
  const count = sourceDescriptionWordCount(text);
  return count >= SOURCE_DESCRIPTION_MIN_WORDS && count <= SOURCE_DESCRIPTION_MAX_WORDS;
}

/**
 * The strength of a source, from most to least authoritative. One vocabulary
 * shared by the stored `source_refs.source_strength` column, the admin API and
 * the authoring checklist (where a checklist source calls it `strength`).
 *
 * `primary`           official denominational document
 * `strong_secondary`  scholarship that is settled
 * `secondary`         credible secondary source
 * `contested`         debated or contested secondary source
 * `inferred`          no written source, an explicitly flagged inference
 */
export const SOURCE_STRENGTHS = Object.freeze([
  'primary',
  'strong_secondary',
  'secondary',
  'contested',
  'inferred',
]);

/** Human-readable labels for the strength vocabulary. */
export const SOURCE_STRENGTH_LABELS = Object.freeze({
  primary: 'Primary (official denominational document)',
  strong_secondary: 'Strong secondary (scholarship settled)',
  secondary: 'Credible secondary',
  contested: 'Contested secondary',
  inferred: 'Inferred (no written source)',
});

/** Certainty levels from firmest to weakest. */
export const CERTAINTY_ORDER = Object.freeze(['Certain', 'Pretty Sure', 'Leaning', 'Not Sure']);

/** Whether a value is one of SOURCE_STRENGTHS. */
export function isSourceStrength(value) {
  return typeof value === 'string' && SOURCE_STRENGTHS.includes(value);
}

/**
 * The strength a stored citation or checklist source records. An inferred
 * basis is always `inferred`; a written source without a recorded strength
 * (a citation saved before the strength column existed) returns null and is
 * left out of certainty-cap judgement until its strength is recorded.
 */
export function sourceStrengthOf(source) {
  if (source === null || typeof source !== 'object') return null;
  if (source.inferred === true || source.is_inferred === true || source.is_inferred === 1) {
    return 'inferred';
  }
  const raw = source.source_strength ?? source.strength;
  return isSourceStrength(raw) ? raw : null;
}

/**
 * The highest certainty the evidence of one answer supports (§3.3).
 *
 * Primary or settled scholarship allows `Certain`; a credible secondary source
 * allows `Pretty Sure`; contested evidence allows `Leaning`. An inferred basis
 * (no written source) also caps at `Pretty Sure`, so the author can state how
 * strongly the context supports the inference: `Not Sure`, `Leaning` or
 * `Pretty Sure` — never `Certain`. The cap applies to certainty alone: tolerance
 * (public importance) is independent and still spans the full range from
 * `Extremely Accepting` to `Salvation issue` for an inferred stance, according
 * to the most probable stance. `Not Sure` is always allowed. Returns null
 * when there is no citable source (that gap is reported by the citation rule,
 * not here).
 */
export function certaintyCapFor(sources) {
  const rank = { Leaning: 1, 'Pretty Sure': 2, Certain: 3 };
  let best = null;
  for (const source of sources ?? []) {
    if (!isCitableSource(source)) continue;
    const strength = sourceStrengthOf(source);
    // Citations recorded before the strength column existed carry no rating;
    // they do not trigger a cap until someone records their strength.
    if (strength === null) continue;
    let cap;
    if (strength === 'primary' || strength === 'strong_secondary') cap = 'Certain';
    else if (strength === 'secondary' || strength === 'inferred') cap = 'Pretty Sure';
    else cap = 'Leaning';
    if (best === null || rank[cap] > rank[best]) best = cap;
  }
  return best;
}

/**
 * Validate one source reference.
 *
 * Errors (blocking): a citation, a known table, a row id; a url that is not
 * http(s); a retrieved_at that is not an ISO date. Everything else is
 * optional, including the field name (null means the whole row).
 *
 * `is_inferred` marks an inferred stance: the reference explains in
 * citation_text how the stance was inferred (why it follows from the body's
 * known belief and practice) and carries no written source, so a URL is
 * forbidden. A written citation (the default) may carry one.
 *
 * @param {object} ref The reference to check.
 * @param {{row?: number}} [context] Optional 1-based row for the finding.
 * @returns {{ok: boolean, errors: Array<object>, warnings: Array<object>}}
 */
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


/**
 * Whether a checklist source becomes a stored citation.
 *
 * One definition shared by the authoring rules and the apply planner: a written
 * source with an http(s) URL, or an inferred basis flagged `inferred: true`
 * with its title. Bare titles (rule-document and working references) are not
 * stored citations and do not count as evidence for an answer.
 *
 * @param {unknown} source A checklist `sources` entry.
 * @returns {boolean} True when the entry is persisted as a citation.
 */
export function isCitableSource(source) {
  if (source === null || typeof source !== 'object' || Array.isArray(source)) return false;
  const url = typeof source.url === 'string' ? source.url.trim() : '';
  if (source.inferred === true) {
    // An inferred basis states its basis in the title and carries no URL.
    return url === '' && typeof source.title === 'string' && source.title.trim() !== '';
  }
  return /^https?:\/\//i.test(url);
}
