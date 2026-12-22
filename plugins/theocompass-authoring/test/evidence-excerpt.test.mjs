import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildEvidenceExcerpts, writeEvidenceExcerpts } from '../scripts/evidence-excerpts.mjs';

const PACK = [
  '# Evidence pack — DENOM_X Test Church',
  '',
  '## 1. Identity card',
  '',
  '- **Name:** Test Church',
  '',
  '## 2. Official / primary sources',
  '',
  '- **Catechism of the Catholic Church (CCC)** 1993, online, https://example.org/ccc — retrieved 2026-12-22. **Strength:** `primary`.',
  '- **Second Vatican Council, Dogmatic Constitution on the Church *Lumen Gentium* (LG)** 1964, https://example.org/lg — **Strength:** `primary`.',
  '- **National Statistical Yearbook** data page, https://example.org/stats — **Strength:** `secondary`.',
  '',
  '## 3. Question ledger (quick scope)',
  '',
  '| Q | Question | Current certainty / tolerance | Current answer | Evidence (citation_text — strength) |',
  '|---|---|---|---|---|',
  '| CHR_01 | What is the Church? | Certain / Opposed | A visible society | CCC 811–816 (primary) — visible society; LG 8 (primary). |',
  '| ESC_02 | Will the Church be raptured? | Certain / Opposed | No | **TODO: unverified** — no locus found. |',
  '',
  '## 4. Gaps, cautions and open questions',
  '',
  '- **Partial fits:** CHR_01 wording is narrower than the source.',
  '- **Doctrinal tensions to flag for a human reviewer:**',
  '  - **ESC_02:** left without evidence; a human reviewer must check.',
  '- **Strength caveats:** all labels follow the pack README.',
  '',
].join('\n');

test('evidence excerpts: one file per question with its own row, cautions and matched sources', () => {
  const r = buildEvidenceExcerpts(PACK);
  assert.equal(r.questions.length, 2);
  const chr = r.questions.find((q) => q.qid === 'CHR_01');
  assert.match(chr.markdown, /Current certainty \/ tolerance:\*\* Certain \/ Opposed/);
  assert.match(chr.markdown, /CCC 811–816 \(primary\)/);
  assert.match(chr.markdown, /wording is narrower/);
  assert.doesNotMatch(chr.markdown, /ESC_02/);
  // acronym (CCC), acronym-in-parentheses (LG) and title word (Lumen) all identify their source
  assert.equal(chr.sources.length, 2);
  const joined = chr.sources.join('\n');
  assert.match(joined, /https:\/\/example\.org\/ccc \[primary\]/);
  assert.match(joined, /https:\/\/example\.org\/lg/);
  assert.ok(chr.sources.every((s) => !s.includes('example.org/stats')), 'unrelated source must not be attached');
  const esc = r.questions.find((q) => q.qid === 'ESC_02');
  assert.equal(esc.sources.length, 0);
  assert.match(esc.markdown, /`_sources\.md`/);
  assert.match(esc.markdown, /left without evidence/);
  assert.doesNotMatch(esc.markdown, /wording is narrower/);
  // global cautions (lines naming no question) are not repeated inside excerpts
  assert.equal(r.globalCautions.length, 2);
  assert.ok(r.globalCautions.some((c) => /Strength caveats/.test(c)));
  assert.ok(r.globalCautions.some((c) => /Doctrinal tensions/.test(c)));
  assert.match(r.sources, /National Statistical Yearbook/);
});

test('evidence excerpts: nested bullets render as bullets and index flags unverified rows', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tc-excerpt-'));
  try {
    const r = writeEvidenceExcerpts(PACK, dir);
    assert.equal(r.files, 2);
    const names = readdirSync(dir).sort();
    assert.deepEqual(names, ['CHR_01.md', 'ESC_02.md', '_index.md', '_shared-cautions.md', '_sources.md']);
    const esc = readFileSync(join(dir, 'ESC_02.md'), 'utf8');
    assert.doesNotMatch(esc, /- - /);
    assert.match(esc, /- \*\*ESC_02:\*\* left without evidence/);
    const index = readFileSync(join(dir, '_index.md'), 'utf8');
    assert.match(index, /\| ESC_02 \| \d+ \| 1 \| 0 \| \*\*unverified\/TODO in ledger\*\* \|/);
    assert.match(index, /\| CHR_01 \| \d+ \| 1 \| 2 \| {2}\|/);
    assert.match(readFileSync(join(dir, '_shared-cautions.md'), 'utf8'), /Strength caveats/);
    assert.match(readFileSync(join(dir, '_sources.md'), 'utf8'), /https:\/\/example\.org\/ccc/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
