"""Bridge from export projections to shared/rules validation."""
import json
import subprocess
import export_masters_common as C
from export_masters_common import ExportError
VALIDATOR_JS = """
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const payload = JSON.parse(readFileSync(0, 'utf8'));
const rules = await import(pathToFileURL(payload.rules).href);
const files = [];
let warnings = 0;
let optionlessRows = 0;
let legacyInvalidSilences = 0;
const record = (kind, entry, result) => {
  warnings += (result.warnings || []).length;
  for (const error of result.errors || []) {
    // The committed question master contains 93 reference rows that have no
    // answer options at all; only the 32 quiz questions carry options. The
    // admin list also reports validateQuestion's option-count rule on those
    // rows. Only the 93 reviewed legacy ids carry this exporter marker; a new
    // question with zero options still fails. Keep every other check.
    if (kind === 'validateQuestion' && error.rule === 'question_option_count' &&
        entry.legacyOptionless === true &&
        (entry.record.options || []).length === 0) {
      optionlessRows += 1;
      continue;
    }
    // Two committed legacy cells (DENOM_059 GOD_01 / WOR_20) carry a blank
    // answer with labels that are not one of the two silence pairs. They are
    // reported (counted below) and kept untouched; no labels are invented for
    // them. Only these exact legacy cells carry the exporter marker.
    if (kind === 'validateDenomination' && error.rule === 'denomination_silence_pair' &&
        (entry.legacyInvalidSilences || []).some(qid => String(error.column || '').startsWith(qid + '_'))) {
      legacyInvalidSilences += 1;
      continue;
    }
    files.push({file: entry.file, validator: kind, index: entry.index,
      id: entry.id, error});
  }
};
for (const entry of payload.questions || []) {
  record('validateQuestion', entry, rules.validateQuestion(entry.record, {
    categories: payload.categories, modes: payload.modeFlags,
  }));
}
for (const entry of payload.scoring || []) {
  record('validateScoring', entry, rules.validateScoring(entry.record, {
    mode: entry.mode, row: entry.index,
  }));
}
for (const entry of payload.denominations || []) {
  record('validateDenomination', entry, rules.validateDenomination(
    entry.record, payload.denomContext));
}
process.stdout.write(JSON.stringify({findings: files, warnings, optionlessRows, legacyInvalidSilences}));
"""
def validate_outputs(meta, outputs):
    """Run the three shared rules over the selected projections in one Node call."""
    payload = {
        'rules': C.RULES_INDEX,
        'categories': list(meta['categoryLabels'].keys()),
        'modeFlags': meta['modeFlags'],
        'questions': [], 'scoring': [], 'denominations': [],
        'denomContext': None,
    }
    findings = []
    for output in outputs.values():
        findings.extend(output.get('shapeErrors') or [])
        for entry in output.get('entries') or []:
            entry['file'] = output['name']
        if output['key'] == C.QUESTIONS:
            payload['questions'].extend(output.get('entries') or [])
        elif output['key'] in (C.SCORING, C.HIDDEN):
            payload['scoring'].extend(output.get('entries') or [])
        elif output['key'] == C.DENOMINATIONS:
            payload['denominations'].extend(output.get('entries') or [])
            payload['denomContext'] = output['context']
    if payload['questions'] or payload['scoring'] or payload['denominations']:
        result = subprocess.run(
            ['node', '--input-type=module', '-e', VALIDATOR_JS],
            cwd=C.ROOT, input=json.dumps(payload), capture_output=True, text=True,
        )
        if result.returncode != 0:
            raise ExportError('shared/rules validation failed to run: ' +
                              (result.stderr.strip() or result.stdout.strip()))
        try:
            checked = json.loads(result.stdout)
        except ValueError as error:
            raise ExportError('shared/rules validator returned non-JSON: %s' % error)
        for finding in checked.get('findings') or []:
            error = finding.get('error') or {}
            findings.append({
                'file': finding.get('file'), 'row': finding.get('index'),
                'column': error.get('column'), 'rule': error.get('rule'),
                'message': error.get('message'),
                'validatorRow': error.get('row'),
                'validator': finding.get('validator'),
                'id': finding.get('id'),
            })
        warnings = int(checked.get('warnings') or 0)
        skipped_optionless = int(checked.get('optionlessRows') or 0)
        skipped_legacy_silence = int(checked.get('legacyInvalidSilences') or 0)
    else:
        warnings = skipped_optionless = skipped_legacy_silence = 0
    return findings, warnings, skipped_optionless, skipped_legacy_silence
