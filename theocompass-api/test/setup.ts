import { applyD1Migrations, env } from 'cloudflare:test';
import type { D1Migration } from 'cloudflare:test';
import { beforeAll } from 'vitest';

// Storage is isolated per test, so every test file starts with an empty D1
// database: apply the real migrations once, then each test seeds what it needs.
//
// 0010 is applied like every other migration. Its two CREATE IF NOT EXISTS
// statements are the bootstrap that makes it safe on a blank D1: it creates
// answer_options and denomination_selected_options (three columns), then ALTERs
// in answer_option_id / answer_option_ids, so every spec starts on the shape
// production has. test/selected-option-fk.spec.ts still builds its own
// legacy-shaped fixture to exercise the one-time backfill path.
const migrations = env.TEST_MIGRATIONS as D1Migration[];

beforeAll(async () => {
	await applyD1Migrations(env.DB, migrations);
});
