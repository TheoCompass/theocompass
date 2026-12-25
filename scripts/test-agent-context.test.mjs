/**
 * Guard for agent-facing context: rulebook constants must match the code that
 * enforces them, generated changelogs must keep their canonical headers, the
 * design-token baseline must only name registered rules, and the inventory
 * must list every agent-facing file.
 *
 * Run: node --test scripts/test-agent-context.test.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { AUTHORING_LIMITS } from '../shared/rules/authoring-text.js';
import { checkHiddenState } from '../shared/rules/authoring-hidden.js';
import { checkQuestionContentState } from '../shared/rules/authoring-content.js';
import {
  answerCertaintyEvidenceFindings,
  answerCitationFindings,
  answerLabelCitationFindings,
} from '../shared/rules/authoring-citations.js';
import { AXIS_KEYS } from '../shared/rules/labels.js';
import { ENTRIES_FILE_HEADER, LATEST_FILE_HEADER } from './build_changelog.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const DOCS = [
  'AGENTS.md',
  'INVARIANTS.md',
  'docs/DATA_AUTHORING_RULES.md',
  'docs/AUTHORING_GUIDE.md',
  'docs/DESIGN_SYSTEM.md',
  'docs/DEVELOPER_GUIDE.md',
];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = relative(ROOT, full).replaceAll('\\', '/');
    if (rel === '.git' || rel.includes('/node_modules/') || rel === 'node_modules') continue;
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, out);
    else out.push(rel);
  }
  return out;
}

function agentFiles() {
  const files = walk(ROOT).filter((file) => {
    if (/(^|\/)AGENTS\.md$/.test(file)) return true;
    if (DOCS.includes(file)) return true;
    if (file.startsWith('plugins/') && !file.includes('/test/')) {
      return /\.(md|ya?ml|js)$/.test(file) && !file.endsWith('package.json');
    }
    return false;
  });
  return [...new Set(files)].sort();
}

const find = (findings, rule) => findings.find((f) => f.rule === rule);
const SOURCE_URL = { title: 'Official source', url: 'https://example.org/teaching', strength: 'primary' };
const inferred = { title: 'The body rejects the premise as contrary to its founder teaching', inferred: true };

describe('agent-facing inventory', () => {
  it('lists every discovered agent-facing file in docs/AGENT_CONTEXT_AUDIT.md', () => {
    const audit = read('docs/AGENT_CONTEXT_AUDIT.md');
    const listed = new Set([...audit.matchAll(/^\| `([^`]+)` \|/gm)].map((m) => m[1]));
    const missing = agentFiles().filter((file) => !listed.has(file));
    assert.deepEqual(missing, [], `add to inventory: ${missing.join(', ')}`);
  });

  it('covers every agent instruction file and keeps the policy hard rules', () => {
    for (const file of ['AGENTS.md', 'INVARIANTS.md', 'theocompass-api/AGENTS.md']) {
      assert.ok(existsSync(join(ROOT, file)), `${file} must exist`);
    }
    const agents = read('AGENTS.md');
    for (const needle of ['Plan gate', 'one-way doors', 'use browser', 'Completion report', 'INVARIANTS.md']) {
      assert.ok(agents.includes(needle), `AGENTS.md lost required policy: ${needle}`);
    }
    const invariants = read('INVARIANTS.md');
    for (const needle of ['NULL', 'shared/rules', 'calibrateMatchPercentage', 'migrations/', '--no-ff', 'changelog']) {
      assert.ok(invariants.includes(needle), `INVARIANTS.md lost required invariant: ${needle}`);
    }
  });

  it('keeps agent context within the recorded bloat budgets', () => {
    const budgets = {
      'AGENTS.md': 6000,
      'INVARIANTS.md': 1600,
      'docs/DATA_AUTHORING_RULES.md': 45000,
      'plugins/theocompass-authoring/lib/brief.js': 16000,
      'plugins/theocompass-authoring/lib/tools-review.js': 15000,
    };
    for (const [file, max] of Object.entries(budgets)) {
      const size = Buffer.byteLength(read(file), 'utf8');
      assert.ok(size <= max, `${file} is ${size} bytes, over its ${max}-byte context budget`);
    }
  });
});

describe('data authoring rulebook matches shared rules', () => {
  const doc = read('docs/DATA_AUTHORING_RULES.md');

  it('documents the exact word and option limits enforced by AUTHORING_LIMITS', () => {
    const answerRow = doc.split('\n').find((line) => line.startsWith('| Answer wording'));
    const descriptionRow = doc.split('\n').find((line) => line.startsWith('| Description (`answer_options.description`)'));
    const labelRow = doc.split('\n').find((line) => line.startsWith('| Label (`answer_options.theological_label`)'));
    assert.ok(answerRow && descriptionRow && labelRow, 'length table rows missing');
    assert.match(answerRow, new RegExp(`≤ ${AUTHORING_LIMITS.answerTextMaxWords} words`));
    assert.match(answerRow, new RegExp(`≤ ${AUTHORING_LIMITS.answerTextPreferredMaxWords} preferred`));
    assert.match(descriptionRow, new RegExp(`≤ ${AUTHORING_LIMITS.descriptionMaxWords} words`));
    assert.match(descriptionRow, new RegExp(`≤ ${AUTHORING_LIMITS.descriptionPreferredMaxWords} preferred`));
    assert.match(labelRow, new RegExp(`≤ ${AUTHORING_LIMITS.labelMaxWords} words`));
    assert.match(doc, new RegExp(`minimum of ${AUTHORING_LIMITS.optionMinCount} stays`));
    assert.match(doc, new RegExp(`region ${AUTHORING_LIMITS.regionMaxWords === 4 ? '1–4 words' : `${AUTHORING_LIMITS.regionMaxWords} words`}`));
  });

  it('lists the same twelve axes as shared/rules/labels.js', () => {
    const section = doc.slice(doc.indexOf('### 2.1'), doc.indexOf('### 2.2'));
    const keys = [...section.matchAll(/^\| \d+ \| `([a-z_]+)` \|/gm)].map((m) => m[1]);
    assert.deepEqual(keys, AXIS_KEYS.map((key) => key.toLowerCase()));
  });

  it('does not document rule ids that no code implements', () => {
    const code = [
      ...walk(join(ROOT, 'shared/rules')).filter((f) => f.endsWith('.js')),
      ...walk(join(ROOT, 'plugins/theocompass-authoring/lib')).filter((f) => f.endsWith('.js')),
    ].map(read).join('\n');
    const implemented = new Set([...code.matchAll(/['"](authoring_[a-z0-9_]+)['"]/g)].map((m) => m[1]));
    const mentioned = new Set([...doc.matchAll(/`(authoring_[a-z0-9_]+)`/g)].map((m) => m[1]));
    assert.ok(mentioned.size > 0, 'rulebook mentions no rule ids');
    const missing = [...mentioned].filter((id) => !implemented.has(id));
    assert.deepEqual(missing, [], `documented but unimplemented rule ids: ${missing.join(', ')}`);
  });

  it('keeps the checklist card threshold aligned with SCORE_CARD_MIN', () => {
    const rules = read('plugins/theocompass-authoring/lib/checklist-rules.js');
    const min = Number(rules.match(/export const SCORE_CARD_MIN = (\d+);/)?.[1]);
    const max = Number(rules.match(/export const SCORE_MAX = (\d+);/)?.[1]);
    assert.ok(Number.isInteger(min) && min > 0 && min <= max);
    assert.match(doc, new RegExp(`Only items scored \\*\\*${min}–${max}\\*\\*`));
    assert.match(doc, new RegExp(`\\| ${min}–${max} \\|`));
    assert.doesNotMatch(doc, /Only items scored 4–10/);
    for (const file of ['render-checklist.js', 'checklist-items.js']) {
      const source = read(`plugins/theocompass-authoring/lib/${file}`);
      assert.doesNotMatch(source, /score\s*>=\s*7\b/, `${file} must use SCORE_CARD_MIN, not a literal 7`);
    }
  });

  it('enforces documented N/A, tie, and hidden-weight semantics', () => {
    const base = { options: [{ id: 'A1', scoring: { Theol_Cons_Lib: 20 } }, { id: 'A2', scoring: { Theol_Cons_Lib: 80 } }], hidden_dimensions: { Theol_Cons_Lib: 60 } };
    assert.equal(checkHiddenState(base).length, 0);
    const zero = checkHiddenState({ ...base, hidden_dimensions: { Theol_Cons_Lib: 0 } });
    assert.ok(find(zero, 'authoring_hidden_zero'));
    const low = checkHiddenState({ ...base, hidden_dimensions: { Theol_Cons_Lib: 1 } });
    assert.equal(low.length, 0, 'any positive weight counts');
    const na = checkHiddenState({ options: [{ id: 'A1', scoring: { Theol_Cons_Lib: 'N/A' } }, { id: 'A2', scoring: { Theol_Cons_Lib: 'N/A' } }], hidden_dimensions: { Theol_Cons_Lib: 'N/A' } });
    assert.equal(na.length, 0, 'N/A is not 0 and is valid on a dropped axis');
    const tied = checkHiddenState({ options: [{ id: 'A1', scoring: { Theol_Cons_Lib: 40 } }, { id: 'A2', scoring: { Theol_Cons_Lib: 40 } }], hidden_dimensions: { Theol_Cons_Lib: 50 } });
    assert.ok(find(tied, 'authoring_axis_all_tied'));
  });

  it('enforces documented citation, silence, and certainty-independence semantics', () => {
    const base = { target: 'answer:Q1:answer_text', value: 'x', kind: 'change', rationale: 'r'.repeat(5), score: 5 };
    const cited = { ...base, sources: [SOURCE_URL] };
    assert.equal(answerCitationFindings([cited]).length, 0);
    assert.ok(find(answerCitationFindings([base]), 'authoring_answer_uncited'));
    const silence = [
      { target: 'answer:Q1:answer_text', value: '', sources: [SOURCE_URL] },
      { target: 'answer:Q1:option_ids', value: [] },
      { target: 'answer:Q1:certainty', value: 'Certain' },
      { target: 'answer:Q1:tolerance', value: 'Opposed' },
    ];
    assert.equal(answerCitationFindings(silence).length, 0);
    const uncitedSilence = silence.map((item) => ({ ...item, sources: [] }));
    assert.ok(find(answerCitationFindings(uncitedSilence), 'authoring_silence_uncited'));
    const labelCited = [{ target: 'answer:Q1:certainty', value: 'Certain', sources: [SOURCE_URL] }];
    assert.ok(find(answerLabelCitationFindings(labelCited), 'authoring_answer_label_cited'));
    const inferredOnly = [
      { target: 'answer:Q1:answer_text', value: 'x', sources: [inferred] },
      { target: 'answer:Q1:certainty', value: 'Certain' },
    ];
    const warnings = answerCertaintyEvidenceFindings(inferredOnly);
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].rule, 'authoring_certainty_inferred_attention');
    assert.equal(warnings[0].severity, 'warning');
  });

  it('checks content word caps, technical words outside labels, and option minimum', () => {
    const word = 'plain';
    const state = {
      full_text: 'Which statement fits?',
      options: [
        { id: 'A1', answer_text: Array.from({ length: AUTHORING_LIMITS.answerTextMaxWords + 1 }, () => word).join(' '), description: 'Short.', theological_label: 'Trinity' },
        { id: 'A2', answer_text: 'Short answer.', description: 'Short description with sacrament inside.', theological_label: 'Other' },
      ],
    };
    const findings = checkQuestionContentState(state);
    assert.ok(findings.some((f) => f.rule === 'authoring_answer_text_length' && f.target === 'option:A1:answer_text' && f.severity === 'error'));
    assert.ok(findings.some((f) => f.rule === 'authoring_technical_word' && f.target === 'option:A2:description'));
    assert.ok(!findings.some((f) => f.rule === 'authoring_technical_word' && f.target === 'option:A1:theological_label'), 'labels may use technical words');
    const thin = checkQuestionContentState({ full_text: 'Which?', options: [{ id: 'A1', answer_text: 'One.', description: 'One.', theological_label: 'One' }] });
    assert.ok(find(thin, 'authoring_option_count'));
  });
});

describe('generated changelog structure', () => {
  it('keeps the canonical header and top-level shape of both generated files', () => {
    const entries = read('frontend/lib/changelog.generated.ts');
    assert.ok(entries.startsWith(ENTRIES_FILE_HEADER), 'changelog.generated.ts header was edited or lost');
    assert.match(entries, /import type \{ ChangelogEntry \} from "\.\/changelog";/);
    assert.match(entries, /export const GENERATED_AT = "[^"]+";/);
    assert.match(entries, /export const ENTRIES: ChangelogEntry\[\] = \[/);
    assert.ok(entries.trimEnd().endsWith('];'), 'ENTRIES array is not terminated');
    const tasks = read('frontend/lib/changelog-tasks.generated.ts');
    assert.ok(tasks.startsWith(LATEST_FILE_HEADER), 'changelog-tasks.generated.ts header was edited or lost');
    assert.match(tasks, /import type \{ LatestCommit \} from "\.\/changelog";/);
    assert.match(tasks, /export const CHANGELOG_SUMMARY = \{/);
    assert.match(tasks, /export const LATEST_BY_TASK: Partial<Record<string, LatestCommit>> = \{/);
    assert.ok(tasks.trimEnd().endsWith('};'), 'LATEST_BY_TASK object is not terminated');
  });
});

describe('design-token guard registry', () => {
  it('restricts baseline entries to registered rules and app files', () => {
    const script = read('scripts/check_design_tokens.mjs');
    const registered = new Set([...script.matchAll(/^\s+id: "([^"]+)"/gm)].map((m) => m[1]));
    assert.ok(registered.size >= 16, `expected the full rule registry, found ${registered.size}`);
    const baseline = JSON.parse(read('scripts/design-token-baseline.json'));
    for (const key of Object.keys(baseline)) {
      const [file, rule] = key.split(' ');
      assert.ok(file?.startsWith('frontend/app/'), `baseline key outside frontend/app: ${key}`);
      assert.ok(registered.has(rule), `baseline names an unregistered rule: ${key}`);
    }
    for (const id of ['legacy-type', 'off-step-type', 'stray-radius', 'box-without-corner', 'clickable-without-cursor']) {
      assert.ok(registered.has(id), `design-token rule missing: ${id}`);
    }
  });
});
