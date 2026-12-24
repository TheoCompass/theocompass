"""Per-file projections from D1 rows back to the six workbook masters.

Every builder returns the same output shape export_masters.py consumes:
key/name/kind/header/rows, plus validator entries (and context / shapeErrors
where applicable). Reads of the committed sheet go through export_masters_common
so check_export_roundtrip can redirect DATA_DIR.
"""
import math
import export_masters_common as C
from export_masters_common import ExportError
def build_questions(db, meta, maps):
    filename = C.QUESTION_FILE
    header, existing = C.read_csv(filename)
    C.require_header(header, [
        'Question_ID', 'Category_Code', 'Priority_Score', 'Differentiation_Power',
        ' User_Familiarity', 'Theological_Importance', 'Category_Priority_Rank',
        'Full_Question', 'Logical_Order_Deep',
    ], filename)
    options_by_qid = {}
    for option in sorted(db['answer_options'], key=lambda row: str(row.get('id') or '')):
        options_by_qid.setdefault(str(option.get('question_id') or ''), []).append(option)
    scoring_by_id = {str(row.get('answer_id')): row for row in db['answer_scoring']}
    questions_by_id = {str(row['id']): row for row in db['questions']}
    previous = C.previous_by_key(existing, 0)
    order = C.ordered_ids(existing, set(questions_by_id), 0)
    rows, entries = [], []
    for index, qid in enumerate(order, start=1):
        row = questions_by_id[qid]
        before = previous.get(qid)
        optional = lambda column: (
            before[column] if before is not None and len(before) > column else '')
        rows.append([
            qid,
            C.text(row.get('category_code')),
            C.number_text(row.get('priority_score')),
            optional(3), optional(4), optional(5), optional(6),
            C.sheet_text(before, 7, C.text(row.get('full_text'))),
            optional(8),
        ])
        q_options = []
        for option in options_by_qid.get(qid, []):
            option_id = str(option.get('id'))
            scoring_row = scoring_by_id.get(option_id)
            scoring = None
            if scoring_row is not None:
                scoring = {
                    axis: C.csv_text(scoring_row.get(db_col))
                    for _, db_col, axis in maps['score']
                }
            q_options.append({
                'id': option_id,
                'answer_text': option.get('answer_text'),
                'theological_label': option.get('theological_label'),
                'description': option.get('description'),
                'scoring': scoring,
            })
        record = {
            'id': qid,
            'category_code': row.get('category_code'),
            'priority_score': row.get('priority_score'),
            'full_text': row.get('full_text'),
            'include_quick': row.get('include_quick'),
            'include_standard': row.get('include_standard'),
            'include_deep': row.get('include_deep'),
            'display_order_quick': row.get('display_order_quick'),
            'display_order_standard': row.get('display_order_standard'),
            'display_order_deep': row.get('display_order_deep'),
            'options': q_options,
        }
        entries.append({
            'index': index, 'id': qid, 'record': record,
            'legacyOptionless': qid in C.LEGACY_OPTIONLESS_QUESTION_IDS,
        })
    return {
        'key': C.QUESTIONS, 'name': filename, 'kind': 'csv', 'header': header,
        'rows': rows, 'entries': entries,
    }
def axis_cells(row, mapping):
    "Return (headers, display cells, raw axis record) for one scoring row."
    header = [column for column, _, _ in mapping]
    cells = [C.csv_text(row.get(db_col)) for _, db_col, _ in mapping]
    axes = {axis: row.get(db_col) for _, db_col, axis in mapping}
    return header, cells, axes
def build_scoring(db, meta, maps):
    filename = C.SCORING_FILE
    header, existing = C.read_csv(filename)
    fixed = ['Answer_ID', 'Question_ID', 'Question_Full_Text', 'Answer',
             'Full_Description', 'Theological_Label']
    C.require_header(header, fixed + [column for column, _, _ in maps['score']], filename)
    questions = {str(row['id']): row for row in db['questions']}
    scoring_by_id = {str(row.get('answer_id')): row for row in db['answer_scoring']}
    by_id = {str(row['id']): row for row in db['answer_options']}
    previous = C.previous_by_key(existing, 0)
    order = C.ordered_ids(existing, set(by_id), 0)
    rows, entries = [], []
    for index, answer_id in enumerate(order, start=1):
        row = by_id[answer_id]
        before = previous.get(answer_id)
        question = questions.get(str(row.get('question_id') or ''), {})
        _, cells, axes = axis_cells(scoring_by_id.get(answer_id, {}), maps['score'])
        rows.append([
            answer_id,
            C.text(row.get('question_id')),
            C.sheet_text(before, 2, C.text(question.get('full_text'))),
            C.sheet_text(before, 3, C.text(row.get('answer_text'))),
            C.sheet_text(before, 4, C.text(row.get('description'))),
            C.sheet_text(before, 5, C.text(row.get('theological_label'))),
        ] + cells)
        entries.append({
            'index': index, 'id': answer_id, 'mode': 'answer', 'file': filename,
            'record': {'answer_id': answer_id, 'axes': axes},
        })
    return {
        'key': C.SCORING, 'name': filename, 'kind': 'csv', 'header': header,
        'rows': rows, 'entries': entries,
    }
def build_hidden(db, meta, maps):
    filename = C.HIDDEN_FILE
    header, existing = C.read_csv(filename)
    fixed = ['Category', 'Question_ID', 'Question_Full_Text']
    C.require_header(header, fixed + [column for column, _, _ in maps['hidden']], filename)
    labels = meta['categoryLabels']
    by_id = {str(row['question_id']): row for row in db['hidden_dimensions']}
    previous = C.previous_by_key(existing, 1)
    order = C.ordered_ids(existing, set(by_id), 1)
    rows, entries = [], []
    for index, qid in enumerate(order, start=1):
        row = by_id[qid]
        before = previous.get(qid)
        code = C.text(row.get('category_code'))
        category = labels.get(code, 'Other' if code == '' else code)
        _, cells, axes = axis_cells(row, maps['hidden'])
        rows.append([
            category, qid,
            C.sheet_text(before, 2, C.text(row.get('question_full_text'))),
        ] + cells)
        entries.append({
            'index': index, 'id': qid, 'mode': 'hidden', 'file': filename,
            'record': {'question_id': qid, 'axes': axes},
        })
    return {
        'key': C.HIDDEN, 'name': filename, 'kind': 'csv', 'header': header,
        'rows': rows, 'entries': entries,
    }
def build_sequence(db, meta, maps):
    filename = C.SEQUENCE_FILE
    header, existing = C.read_csv(filename)
    C.require_header(header, [
        'Question_ID', 'Category_Code', 'Priority_Score', 'Category_Rank',
        'Category_Display_Order', 'Include_Quick', 'Display_Order_Quick',
        'Include_Standard', 'Display_Order_Standard', 'Include_Deep',
        'Display_Order_Deep',
    ], filename)
    questions = {str(row['id']): row for row in db['questions']}
    previous = C.previous_by_key(existing, 0)
    order = C.ordered_ids(existing, set(questions), 0)
    rows, shape_errors = [], []
    display_columns = {
        'display_order_quick': 'Display_Order_Quick',
        'display_order_standard': 'Display_Order_Standard',
        'display_order_deep': 'Display_Order_Deep',
    }
    for index, qid in enumerate(order, start=1):
        row = questions[qid]
        before = previous.get(qid)
        optional = lambda column: (
            before[column] if before is not None and len(before) > column else '')
        for db_column, file_column in display_columns.items():
            value = row.get(db_column)
            if value is not None and (
                    isinstance(value, bool) or not isinstance(value, (int, float)) or
                    not math.isfinite(value)):
                shape_errors.append({
                    'file': filename, 'row': index, 'column': file_column,
                    'rule': 'sequence_display_order_number',
                    'message': '%s is %r; expected a finite number or NULL' %
                               (db_column, value),
                })
        rows.append([
            qid,
            C.text(row.get('category_code')),
            C.number_text(row.get('priority_score')),
            optional(3), optional(4),
            C.flag_text(row.get('include_quick')),
            C.number_text(row.get('display_order_quick')),
            C.flag_text(row.get('include_standard')),
            C.number_text(row.get('display_order_standard')),
            C.flag_text(row.get('include_deep')),
            C.number_text(row.get('display_order_deep')),
        ])
    return {
        'key': C.SEQUENCE, 'name': filename, 'kind': 'csv', 'header': header,
        'rows': rows, 'entries': [], 'shapeErrors': shape_errors,
    }
def next_family_id(existing_rows, fresh_names):
    ids = [row[0] for row in existing_rows if row]
    numbers = [int(value[4:]) for value in ids
               if value.upper().startswith('FAM_') and value[4:].isdigit()]
    next_number = max(numbers or [0]) + 1
    assigned = {}
    for name in fresh_names:
        assigned[name] = 'FAM_%03d' % next_number
        next_number += 1
    return assigned
def build_families(db, meta, maps):
    filename = C.FAMILIES_FILE
    header, existing = C.read_csv(filename)
    C.require_header(header, [
        'Family_ID', 'Family_Name', 'Founded_Century', 'Region_Origin',
        'Est_Members_Global', 'Description',
    ], filename)
    family_rows = db['denomination_families']
    name_counts = {}
    for row in family_rows:
        name = str(row.get('family_name') or '')
        name_counts[name] = name_counts.get(name, 0) + 1
    families = {str(row['family_name']): row for row in family_rows}
    previous_by_name = {row[1]: row for row in existing if len(row) > 1}
    current_names = [row[1] for row in existing if len(row) > 1]
    known = [name for name in current_names if name in families]
    fresh = sorted(name for name in families if name not in set(current_names))
    new_ids = next_family_id(existing, fresh)
    rows, shape_errors = [], []
    for index, name in enumerate(known + fresh, start=1):
        family = families[name]
        before = previous_by_name.get(name)
        family_id = new_ids[name] if before is None else before[0]
        if name.strip() == '':
            shape_errors.append({
                'file': filename, 'row': index, 'column': 'Family_Name',
                'rule': 'family_name_required', 'message': 'family name is empty',
            })
        if name_counts.get(name, 0) > 1:
            shape_errors.append({
                'file': filename, 'row': index, 'column': 'Family_Name',
                'rule': 'family_name_unique',
                'message': 'family name %r appears %d times in D1' %
                           (name, name_counts[name]),
            })
        rows.append([
            family_id,
            name,
            C.sheet_text(before, 2, C.text(family.get('century'))),
            C.sheet_text(before, 3, C.text(family.get('region_origin'))),
            C.sheet_text(before, 4, C.text(family.get('approx_members'))),
            C.sheet_text(before, 5, C.text(family.get('description'))),
        ])
    return {
        'key': C.FAMILIES, 'name': filename, 'kind': 'csv', 'header': header,
        'rows': rows, 'entries': [], 'shapeErrors': shape_errors,
    }
def build_denominations(db, meta, maps):
    filename = C.DENOM_FILE
    header, existing = C.read_tsv(filename)
    if not header:
        raise ExportError('%s is missing; its header is the workbook authority' % filename)
    qids = [column[:-len('_Answer')] for column in header
            if column.endswith('_Answer')]
    C.require_header(header, [
        'Denomination_ID', 'Denomination_Name', 'Denomination_Family',
        'Founded_Year', 'Founded_Century', 'Region_Origin', 'Is_Active',
        'Est_Members_Global', 'Description', 'Major_Proponents',
    ] + [suffix for qid in qids for suffix in (
        qid + '_Answer', qid + '_Certainty', qid + '_Tolerance')] + ['Column 107'],
        filename)
    denominations = {str(row['id']): row for row in db['denominations']}
    selected = {(str(row.get('denomination_id')), str(row.get('question_id'))):
                row for row in db['denomination_selected_options']}
    answers = {(str(row.get('denomination_id')), str(row.get('question_id'))):
               row for row in db['denomination_answers']}
    previous = C.previous_by_key(existing, 0)
    order = C.ordered_ids(existing, set(denominations), 0)
    parse_members = C.seed_function('parse_members')
    rows, entries, shape_errors = [], [], []
    for index, did in enumerate(order, start=1):
        row = denominations[did]
        before = previous.get(did)
        optional = lambda column: (
            before[column] if before is not None and len(before) > column else '')
        before_members = before[7] if before is not None and len(before) > 7 else ''
        members = row.get('est_members_global')
        if parse_members(before_members) == parse_members(members):
            members_out = before_members
        else:
            members_out = C.number_text(members)
        out = [
            did,
            C.sheet_text(before, 1, C.text(row.get('name'))),
            C.sheet_text(before, 2, C.text(row.get('family'))),
            C.sheet_text(before, 3, C.text(row.get('founded_year'))),
            optional(4),
            C.sheet_text(before, 5, C.text(row.get('region_origin'))),
            C.flag_text(row.get('is_active')),
            members_out,
            C.sheet_text(before, 8, C.text(row.get('description'))),
            optional(9),
        ]
        record_answers, legacy_invalid_silences = [], []
        for q_index, qid in enumerate(qids):
            column0 = 10 + q_index * 3
            sel = selected.get((did, qid)) or {}
            ans = answers.get((did, qid)) or {}
            answer = C.text(sel.get('answer_text')).strip()
            certainty = C.text(ans.get('certainty')).strip()
            tolerance = C.text(ans.get('tolerance')).strip()
            present = bool(answer or certainty or tolerance)
            legacy_judgement = False
            if (not present and (did, qid) in C.LEGACY_JUDGEMENT_ONLY_CELLS and
                    before is not None and len(before) > column0 + 2):
                old_answer = before[column0]
                old_certainty = before[column0 + 1]
                old_tolerance = before[column0 + 2]
                if (old_answer == '' and old_certainty.strip() and
                        old_tolerance.strip()):
                    certainty, tolerance = old_certainty, old_tolerance
                    present = legacy_judgement = True
            valid_silence = bool(
                present and not answer and certainty and tolerance and
                (certainty, tolerance) in C.SILENCE_PAIRS)
            if legacy_judgement and not valid_silence:
                legacy_invalid_silences.append(qid)
            if (present and not ((answer or valid_silence) and certainty and tolerance)
                    and not legacy_judgement):
                missing = ('answer' if not answer else
                           'certainty' if not certainty else 'tolerance')
                shape_errors.append({
                    'file': filename, 'row': index,
                    'column': qid + '_' + missing.capitalize(),
                    'rule': 'denomination_answer_triple_incomplete',
                    'message': 'answer, certainty and tolerance must be all '
                               'present or all blank (missing %s)' % missing,
                })
            if present and answer:
                answer_out = C.sheet_text(before, column0,
                                          C.text(sel.get('answer_text')))
            else:
                answer_out = ''
            if present and certainty and tolerance:
                out.extend([answer_out, certainty, tolerance])
                record_answers.append({
                    'question_id': qid,
                    'answer_text': sel.get('answer_text') or '',
                    'certainty': certainty,
                    'tolerance': tolerance,
                })
            else:
                out.extend(['', '', ''])
        out.append(optional(106))
        rows.append(out)
        entries.append({
            'index': index, 'id': did,
            'legacyInvalidSilences': legacy_invalid_silences,
            'record': {
                'id': did, 'name': row.get('name'), 'family': row.get('family'),
                'is_active': row.get('is_active'), 'description': row.get('description'),
                'answers': record_answers,
            },
        })
    options_by_question = {}
    for option in db['answer_options']:
        options_by_question.setdefault(str(option.get('question_id')), []).append(
            str(option.get('answer_text') or ''))
    context = {
        'questions': [{'id': str(row['id'])} for row in db['questions']],
        'optionsByQuestion': options_by_question,
        'families': [str(row['family_name']) for row in db['denomination_families']],
    }
    return {
        'key': C.DENOMINATIONS, 'name': filename, 'kind': 'tsv', 'header': header,
        'rows': rows, 'entries': entries, 'context': context,
        'shapeErrors': shape_errors,
    }
BUILDERS = {
    C.QUESTIONS: build_questions,
    C.HIDDEN: build_hidden,
    C.SCORING: build_scoring,
    C.DENOMINATIONS: build_denominations,
    C.SEQUENCE: build_sequence,
    C.FAMILIES: build_families,
}
