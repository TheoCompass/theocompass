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
 * accepts any field name; denomination_answers is listed because the public
 * page groups its citations by datum, so an invented field would silently
 * disappear from every bucket.
 */
const SOURCE_FIELDS = Object.freeze({
  denomination_answers: Object.freeze(['answer', 'certainty', 'tolerance']),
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

/**
 * Validate one source reference.
 *
 * Errors (blocking): a citation, a known table, a row id; a url that is not
 * http(s); a retrieved_at that is not an ISO date. Everything else is
 * optional, including the field name (null means the whole row).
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

  return { ok: errors.length === 0, errors, warnings };
}
