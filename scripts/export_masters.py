#!/usr/bin/env python3
"""Export all six pipeline masters from D1.

The admin tool writes D1. The pipeline still reads the six files below, so this
is the one bridge back to data/: validate the complete set with shared/rules,
stage every changed file, then replace the masters. No schema column or
pipeline script is involved.

Inventory of what `scripts/generate_sql_seed.py` reads (confirmed against the
script and the committed master headers):

| File | Exact column order | Delimiter | Lines | D1 tables |
| --- | --- | --- | --- | --- |
| TheoCompass (v2.0) - QUESTION_MASTER.csv | Question_ID, Category_Code, Priority_Score, Differentiation_Power, [space]User_Familiarity, Theological_Importance, Category_Priority_Rank, Full_Question, Logical_Order_Deep. After the merge the generator reads Question_ID, Category_Code_x, Priority_Score_x, Full_Question_x. | comma (RFC CSV) | CRLF, no trailing newline | questions |
| TheoCompass (v2.0) - Hidden Dimensions.csv | Category, Question_ID, Question_Full_Text, then the keys of `dim_cols` in source order: Theol_Cons_Lib, Social_Cons_Lib, Counter_Pro_Modernity, Supernatural_Natural, Cultural_Sep_Eng, Clerical_Egal, Divine_Human_Agency, Communal_Individual, Liturgical_Spontaneous, Sacramental_Functional, Literal_Critical, Intellectual_Experiential. | comma (RFC CSV) | CRLF, no trailing newline | hidden_dimensions + questions |
| TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv | Answer_ID, Question_ID, Question_Full_Text, Answer, Full_Description, Theological_Label, then the keys of `score_cols` in source order: Theol_Cons_Lib, Social_Cons_Lib, Counter_Pro_Modern, Super_Nat, Cult_Sep_Eng, Cleric_Egal, Div_Hum_Agency, Commun_Indiv, Liturg_Spont, Sacram_Funct, Literal_Crit, Intellect_Exper. | comma (RFC CSV) | CRLF, no trailing newline | answer_options + answer_scoring |
| TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv | Denomination_ID, Denomination_Name, Denomination_Family, Founded_Year, Founded_Century, Region_Origin, Is_Active, Est_Members_Global, Description, Major_Proponents, then for each QID in this exact order a <QID>_Answer, <QID>_Certainty, <QID>_Tolerance triplet, then Column 107. QIDs: GOD_01, GOD_04, SCR_01, SCR_02, SCR_07, SCR_09, SAL_03, SAL_06, SAL_07, SAL_08, SAL_14, CHR_01, CHR_09, CHR_10, CHR_13, SAC_02, SAC_03, WOR_05, WOR_06, WOR_08, WOR_20, WOR_21, ESC_02, ESC_06, ESC_07, ETH_01, ETH_05, ETH_06, ETH_09, MET_03, MET_04, CHR_19. | tab | CRLF, no trailing newline | denominations + denomination_answers + denomination_selected_options |
| TheoCompass (v2.0) - QUIZ_SEQUENCE.csv | Question_ID, Category_Code, Priority_Score, Category_Rank, Category_Display_Order, Include_Quick, Display_Order_Quick, Include_Standard, Display_Order_Standard, Include_Deep, Display_Order_Deep. | comma (RFC CSV) | CRLF, no trailing newline | questions (mode + display-order columns) |
| TheoCompass (v2.0) - FAMILIES.csv | Family_ID, Family_Name, Founded_Century, Region_Origin, Est_Members_Global, Description. | comma (RFC CSV) | CRLF, no trailing newline | denomination_families |

`score_cols` and `dim_cols` are parsed from generate_sql_seed.py with ast;
their key order is the axis order. The question/sequence/families projections
and the D1-owned denomination columns mirror the generator's row reads. The
remaining workbook columns (priority/rank annotations, provenance, IDs and the
trailing spacer) have no D1 table, so they are preserved from the file on disk.

Usage:
  python3 scripts/export_masters.py [--dry-run] [--local]
      [--file questions|hidden|scoring|denominations|sequence|families]...

Without --file all six are built and validated before any file is replaced.
Without --local the default is the remote theocompass-db, like slice 3.
"""
import argparse
import hashlib
import os
import sys
SCRIPTS = os.path.dirname(os.path.abspath(__file__))
if SCRIPTS not in sys.path:
    sys.path.insert(0, SCRIPTS)
import export_masters_common as C
from export_masters_builders import BUILDERS, build_questions
from export_masters_validation import validate_outputs
from export_masters_common import ExportError
def drift(output, before_bytes, after_bytes):
    key_column = {
        C.QUESTIONS: 0, C.SCORING: 0, C.HIDDEN: 1, C.SEQUENCE: 0,
        C.FAMILIES: 0, C.DENOMINATIONS: 0,
    }[output['key']]
    if output['kind'] == 'tsv':
        old_header, old_rows = C.read_tsv(output['name'])
    else:
        old_header, old_rows = C.read_csv(output['name'])
    if not old_header:
        summary = '%d added, 0 removed, 0 changed' % len(output['rows'])
    else:
        old = C.previous_by_key(old_rows, key_column)
        new = C.previous_by_key(output['rows'], key_column)
        added = sorted(set(new) - set(old))
        removed = sorted(set(old) - set(new))
        changed = sorted(k for k in set(old) & set(new) if old[k] != new[k])
        summary = '%d added, %d removed, %d changed' % (
            len(added), len(removed), len(changed))
        if changed:
            sample = changed[0]
            columns = [
                output['header'][i] if i < len(output['header']) else str(i)
                for i in range(min(len(old[sample]), len(new[sample])))
                if old[sample][i] != new[sample][i]
            ]
            summary += '; first change %s: %s' % (
                sample, ', '.join(columns[:6]))
        if old_header != output['header']:
            summary += '; header changed'
    same = before_bytes == after_bytes
    if same and old_header == output['header'] and old_rows == output['rows']:
        status = 'no changes'
    else:
        status = summary
    return status, hashlib.sha256(before_bytes or b'').hexdigest(), hashlib.sha256(after_bytes).hexdigest()
def write_atomic(outputs):
    """Stage every selected file, then replace all of them or roll back.

    Each file is replaced by a complete, fsynced temp file. A Python-level
    failure attempts to restore every file already replaced, first with an
    atomic rename and then by rewriting the original bytes if rename itself
    keeps failing. If a complete backup cannot be written, the current
    complete new file is left untouched and the partial backup path is
    reported. If a complete backup exists but rewriting still fails, that
    backup is retained. Errors name every recovery path instead of silently
    deleting it.

    Separate files have no single atomic rename, so a process kill between two
    replacements can still show a mixture of complete old/new files; the next
    export is idempotent and repairs that state.
    """
    staged = []
    originals = {}
    replaced = []
    try:
        for output in outputs.values():
            path = C.data_path(output['name'])
            originals[path] = open(path, 'rb').read() if os.path.exists(path) else None
            temporary = path + '.tmp'
            staged.append((temporary, path))
            with open(temporary, 'wb') as handle:
                handle.write(output['content'])
                handle.flush()
                os.fsync(handle.fileno())
        for temporary, path in staged:
            os.replace(temporary, path)
            replaced.append(path)
    except Exception as error:
        rollback_failures = []
        for temporary, _ in staged:
            try:
                if os.path.exists(temporary):
                    os.remove(temporary)
            except OSError as cleanup_error:
                rollback_failures.append('%s: %s' % (temporary, cleanup_error))
        for path in reversed(replaced):
            recovery = path + '.rollback.tmp'
            original = originals[path]
            if original is None:
                try:
                    if os.path.exists(path):
                        os.remove(path)
                except OSError as restore_error:
                    rollback_failures.append('%s: %s; recovery copy: none' %
                                             (path, restore_error))
                continue
            try:
                with open(recovery, 'wb') as handle:
                    handle.write(original)
                    handle.flush()
                    os.fsync(handle.fileno())
            except OSError as backup_error:
                rollback_failures.append(
                    '%s: could not create a complete recovery copy (%s); '
                    'restoration not attempted; partial recovery path: %s' %
                    (path, backup_error, recovery if os.path.exists(recovery) else 'none'))
                continue
            try:
                os.replace(recovery, path)
                continue
            except OSError:
                pass
            try:
                with open(path, 'wb') as handle:
                    handle.write(original)
                    handle.flush()
                    os.fsync(handle.fileno())
                if os.path.exists(recovery):
                    os.remove(recovery)
            except OSError as restore_error:
                rollback_failures.append(
                    '%s: %s; complete recovery copy: %s' %
                    (path, restore_error, recovery if os.path.exists(recovery) else 'none'))
        if rollback_failures:
            raise ExportError(
                'export failed (%s) and rollback was incomplete: %s' %
                (error, ' | '.join(rollback_failures))) from error
        raise
def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--local', action='store_true',
                        help='read the local D1; default is the remote database')
    parser.add_argument('--file', action='append', default=[], metavar='NAME',
                        help='export only this master (repeatable)')
    args = parser.parse_args(argv)
    C.DATA_DIR = globals().get('DATA_DIR', C.DATA_DIR)
    try:
        selected = []
        for requested in args.file:
            key = C.ALIASES.get(requested)
            if key is None:
                raise ExportError('unknown --file %r; choose one of %s' %
                                  (requested, ', '.join(C.ALL_KEYS)))
            if key not in selected:
                selected.append(key)
        if not selected:
            selected = list(C.ALL_KEYS)
        selected = [key for key in C.ALL_KEYS if key in selected]
        meta = C.shared_metadata()
        maps = {
            'score': C.axis_mapping(meta['axisKeys'], C.seed_columns('score_cols'),
                                    'score_cols'),
            'hidden': C.axis_mapping(meta['axisKeys'], C.seed_columns('dim_cols'),
                                     'dim_cols'),
        }
        if ({db for _, db, _ in maps['score']} !=
                {db for _, db, _ in maps['hidden']}):
            raise ExportError('score_cols and dim_cols no longer address the same D1 axes')
        db = C.read_d1(args.local)
        outputs = {}
        for key in selected:
            output = BUILDERS[key](db, meta, maps)
            delimiter = '\t' if output['kind'] == 'tsv' else ','
            output['content'] = C.encode_delimited(
                output['header'], output['rows'], delimiter,
                *C.file_style(output['name'])).encode('utf-8')
            outputs[key] = output
        validation_outputs = dict(outputs)
        if C.SEQUENCE in outputs and C.QUESTIONS not in outputs:
            validation_outputs[C.QUESTIONS] = build_questions(db, meta, maps)
        findings, warnings, skipped_optionless, skipped_legacy_silence = validate_outputs(
            meta, validation_outputs)
        if findings:
            for finding in findings:
                extra = ''
                if finding.get('validatorRow') is not None:
                    extra = ' [shared row %s, %s]' % (
                        finding['validatorRow'], finding.get('validator'))
                print('%s row %s column %s rule %s: %s%s' % (
                    finding.get('file'), finding.get('row'), finding.get('column'),
                    finding.get('rule'), finding.get('message'), extra),
                    file=sys.stderr)
            print('masters:export: refusing to write: %d validation error(s)' %
                  len(findings), file=sys.stderr)
            return 1
        lines = []
        all_same = True
        changed_count = 0
        for output in outputs.values():
            path = C.data_path(output['name'])
            before = open(path, 'rb').read() if os.path.exists(path) else b''
            after = output['content']
            status, before_hash, after_hash = drift(output, before, after)
            same = before == after
            all_same = all_same and same
            changed_count += 0 if same else 1
            lines.append('%s: %s; sha256 %s -> %s%s' % (
                output['name'], status, before_hash, after_hash,
                ' (identical)' if same else ''))
        if args.dry_run:
            print('dry run: no files written')
        elif not all_same:
            write_atomic(outputs)
        for line in lines:
            print(line)
        print('masters:export: ' + ('no changes' if all_same else
                                    '%d file(s) changed' % changed_count))
        if warnings:
            print('warnings: %d shared-rule warning(s), not blocking' % warnings)
        if skipped_optionless:
            print('note: validateQuestion option-count rule not applied to %d '
                  'committed optionless reference row(s)' % skipped_optionless)
        if skipped_legacy_silence:
            print('note: denomination_silence_pair rule not applied to %d '
                  'committed legacy judgement-only cell(s) with a non-silence '
                  'label pair (flagged; no labels invented)' % skipped_legacy_silence)
        return 0
    except ExportError as error:
        C.die(str(error))
if __name__ == '__main__':
    sys.exit(main())
