import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildResearchPrompt } from '../scripts/research-pack.mjs';

test('research pack prompt is compact and contains every quick question once', () => {
  const text = buildResearchPrompt(['DENOM_033']);
  assert.match(text, /under FIVE assistant steps/);
  assert.match(text, /one `research` call per denomination/);
  assert.match(text, /`depth: 2`/);
  assert.match(text, /### DENOM_033 — Maronite Church/);
  assert.match(text, /File to write: docs\/evidence-packs\/DENOM_033\.md/);
  assert.match(text, /node plugins\/theocompass-authoring\/scripts\/onepass\.mjs prompt --ids DENOM_033 --scope quick --mode full/);
  assert.equal((text.match(/^GOD_01: /gm) ?? []).length, 1);
  assert.equal((text.match(/^MET_04: /gm) ?? []).length, 1);
  assert.ok(text.length < 8000, `prompt should stay small, got ${text.length}`);
});

test('research pack prompt includes all requested denominations', () => {
  const text = buildResearchPrompt(['DENOM_034', 'DENOM_035']);
  assert.match(text, /### DENOM_034 — Syro-Malabar/);
  assert.match(text, /### DENOM_035 — Ukrainian Greek Catholic/);
  assert.equal((text.match(/^### DENOM_/gm) ?? []).length, 2);
});
