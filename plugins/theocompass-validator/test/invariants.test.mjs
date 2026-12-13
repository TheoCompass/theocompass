/**
 * Governance guard: `INVARIANTS.md` is load-bearing (root `AGENTS.md` makes a
 * conflict with it a stop condition), so a placeholder left in the file turns a
 * hard rule into a prompt for the next reader to invent one.
 *
 * Runs wherever the plugin's tests run: `npm test` in this folder.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const FILE = join(ROOT, 'INVARIANTS.md');

describe('repository invariants file', () => {
  const content = readFileSync(FILE, 'utf8');

  it('carries no placeholder text', () => {
    assert.doesNotMatch(content, /<fill in/i, 'INVARIANTS.md still contains a <fill in…> prompt');
    assert.doesNotMatch(
      content,
      /\b(?:TODO|TBD|FIXME)\b/,
      'INVARIANTS.md still contains a TODO/TBD/FIXME'
    );
  });

  it('states at least four invariants, each non-empty', () => {
    const bullets = content
      .split('\n')
      .filter((line) => /^\s*-\s+/.test(line))
      .map((line) => line.replace(/^\s*-\s+/, '').trim());

    assert.ok(bullets.length >= 4, `expected >= 4 invariants, found ${bullets.length}`);
    for (const bullet of bullets) {
      assert.ok(bullet.length > 0, 'an invariant bullet is empty');
    }
  });
});
