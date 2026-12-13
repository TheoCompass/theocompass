# Foundations audit — 2026-12-12

Read-only audit of unenforced rules in this repository, run on 2026-12-12.
Measured against the working tree, which was substantially dirty at the time, not against a clean checkout of `main`.
"Enforced" means a local command would go red if someone ran it; the repository has no CI and no git hook.
The 40-claim checklist, the enforcement baseline and the gap-hunt plan were produced at the plan gate and are not reproduced here; each finding names the claim it tests.
Next action: none — F1–F17 are fixed; each row's `**Status**` line names the check that now enforces it. The repository has no CI or git hook, so these run when someone runs them.

## Baseline measured at audit time

| Check | Command | Result |
|---|---|---|
| API suite | `cd theocompass-api && npm test` | exit 0 — **20 files / 233 tests passed** |
| 3 plugin suites | `npm test` in each | exit 0 — d1-schema **15/15**, draft **15/15**, validator **26/26** |
| Design ratchet | `cd frontend && npm run check:tokens` | exit 0 — `design tokens: 0 pinned occurrences, no regressions` |
| Changelog gate | `cd frontend && npm run changelog:check` | **exit 1** — `changelog: snapshot is stale; run node scripts/build_changelog.mjs` |

Suite status is recorded as a baseline only. It is not evidence that any claim is enforced.

## Ranked findings

**3 high / 8 medium / 5 low — 16 findings**

| # | Sev | Blast | Area |
|---|---|---|---|
| F1 | high | silent | data / migrations |
| F2 | high | silent | security gate |
| F3 | high | silent | data ingestion |
| F4 | med | silent→loud | migrations |
| F5 | med | silent | auth |
| F6 | med | silent | scoring |
| F7 | med | silent | rules ownership |
| F8 | med | loud-if-run | changelog |
| F9 | med | silent | governance |
| F10 | med | silent | roadmap |
| F11 | low | loud | design tokens |
| F12 | low | silent | dev surface |
| F13 | low | silent | exporters |
| F14 | low | loud | local sync |
| F15 | low | silent | commit hygiene |
| F16 | med | silent | reproducibility |
| F17 | med | silent | scoring |

## Findings

### F1 — high — a re-seed silently deletes migration 0010's schema (Candidate 1: confirmed)

- **What** — The seed generator drops `denomination_selected_options` and recreates it without the two id columns migration 0010 adds, while D1 records 0010 as already applied.
- **Where** — `scripts/generate_sql_seed.py:138` and `:165`; `theocompass-api/reset.sql:1`; contradicted by `theocompass-api/migrations/0010_selected_option_fk.sql:14`.
- **Claim** — 0010:14-15: *"denomination_selected_options is preserved across a re-seed (see reset.sql), so this backfill runs once against live data."*
- **Gap** — No check compares the seeder's `CREATE TABLE` shape with the migrations' `ALTER TABLE` list. `data:sync-local|remote` runs migrate (0010 already recorded → skipped) → reset (drops the table) → seed (recreates it bare).
- **Evidence** —
  ```
  $ grep -nE 'DROP TABLE|CREATE TABLE denomination_selected_options' scripts/generate_sql_seed.py
  138:    DROP TABLE IF EXISTS denomination_selected_options;
  165:    CREATE TABLE denomination_selected_options (denomination_id TEXT, question_id TEXT, answer_text TEXT);
  $ sed -n '1p' theocompass-api/reset.sql
  DROP TABLE IF EXISTS denomination_selected_options;
  $ stat -f '%Sm %N' theocompass-api/seed.sql theocompass-api/migrations/0010_selected_option_fk.sql
  Dec 10 14:24  theocompass-api/seed.sql
  Dec 10 14:14  theocompass-api/migrations/0010_selected_option_fk.sql
  ```
  The generated `seed.sql` post-dates 0010 and still omits `answer_option_id`/`answer_option_ids`. Third corroboration: `theocompass-api/test/setup.ts:17` filters `!migration.name.startsWith('0010_')` with the comment *"Applying it to an empty database would either fail on the missing tables or pre-create them with the wrong shape"* — the harness works around exactly this divergence.
- **Blast radius** — **Silent.** The FK, the `idx_dso_option` index and the backfill vanish; `shared/rules/answers.js` falls back to exact-text matching, `src/selected-options.ts` probes with `PRAGMA table_info` and quietly uses the legacy 3-column insert, and admin responses emit `answer_option_ids: null`. No error, no red test. Every multi-select join that 0010 normalised degrades back to string matching.
- **Enforce by** — `theocompass-api/test/schema.spec.ts` applies `migrations/*` to a blank D1, then runs the seeder's SQL, and asserts the seeded tables carry exactly the columns and indexes the migrations define (including both `denomination_selected_options` id columns and `idx_dso_option`).
- **Status** — **Fixed.** `migrations/0011_core_schema.sql` now creates the ten core tables, `generate_sql_seed.py` only inserts (its `DROP TABLE`/`CREATE TABLE` block is gone), `reset.sql` deletes rows instead of dropping schema and carries the header, and `schema.spec.ts` is part of the API suite (236 tests).

### F2 — high — the admin gate's default password is `mod`, the code printed in the README

- **What** — `ADMIN_CODE` falls back to the literal `"mod"` when unset; that same gate now protects 16 admin/moderator call sites, not just the roadmap.
- **Where** — `theocompass-api/src/roadmap.ts:69`; comment `src/index.ts:57-59`; 16 sites across `index.ts` (11), `feedback.ts` (2), `issue-reports.ts` (2), `roadmap.ts` (1).
- **Claim** — `index.ts:57-59`: *"when unset the worker falls back to 'mod' so a fresh clone can edit locally. It only guards the roadmap, never anything sensitive."*
- **Gap** — Nothing checks that production sets the secret, and the comment's scope claim is false: the same fallback guards `/api/admin/denominations*`, `/api/admin/questions*`, the feedback moderation PATCH and the issue-report queue. Every test asserts `const ADMIN_CODE = 'mod'` (5 specs), so the suite passes *because* the default is the dev code.
- **Evidence** —
  ```
  $ sed -n '67,70p' theocompass-api/src/roadmap.ts
  function expectedAdminCode(env: { ADMIN_CODE?: string }): string {
    const configured = env.ADMIN_CODE?.trim();
    return configured ? configured : "mod";
  $ grep -rn "ADMIN_CODE = " theocompass-api/test/*.ts | head -2
  admin-denominations.spec.ts:7:const ADMIN_CODE = 'mod';
  admin-questions.spec.ts:7:const ADMIN_CODE = 'mod';
  ```
  README.md:298 publishes `mod` as the in-app dev unlock code.
- **Blast radius** — **Silent, security boundary.** If `wrangler secret put ADMIN_CODE` was never run, anyone who has read the README can rewrite denominations, questions, scoring and moderation state.
- **Enforce by** — Refuse the admin surface when `ADMIN_CODE` is unset outside tests (loud 503), plus one test asserting a worker with no `ADMIN_CODE` binding rejects rather than accepts `mod`. Add a startup assertion that production has the secret.
- **Status** — **Fixed.** An unset `ADMIN_CODE` on a non-local host now answers `503` with `code: "admin_code_unset"`; the documented `mod` survives only for requests on localhost / 127.0.0.1 / [::1], so `wrangler dev` and the two dev hints stay true. One gate (`adminGate`, plus `adminGateFromBody` for unlock) replaces the 16 copy-pasted guards, `vitest.config.mts` declares the test code instead of inheriting a production default, and `test/admin-gate.spec.ts` proves the unset/wrong/right cases on both paths.

### F3 — high — the master CSV → seed path bypasses every rule, and an invalid axis silently becomes N/A

- **What** — `generate_sql_seed.py` calls no validator: any non-numeric axis cell is coerced to `NULL`, and out-of-range numbers pass through unchanged.
- **Where** — `scripts/generate_sql_seed.py:41-47` (`clean_num`), `:0` validator usage.
- **Claim** — README.md:18-19 (*"Run the validator plugin … it catches the export defects that would otherwise surface as a bad seed"*); INVARIANTS.md:6 (N/A is a semantic marker, **never** a catch-all).
- **Gap** — The rule module is *not* consulted on the inbound path. The outbound exporters do consult it (`export_scoring_csv.py:241-269` spawns `node` and imports `shared/rules`, refusing to write on failure); the inbound seeder does not. So rules are enforced D1→CSV and violated CSV→D1.
- **Evidence** —
  ```
  $ grep -c validate scripts/generate_sql_seed.py
  0
  $ sed -n '41,47p' scripts/generate_sql_seed.py
  def clean_num(val):
      if pd.isna(val) or val == 'N/A' or str(val).strip() == '':
          return 'NULL'
      try:
          return str(float(val))
      except ValueError:
          return 'NULL'
  ```
- **Blast radius** — **Silent.** A typo (`1O0`) and a deliberate `N/A` both become `NULL`, i.e. the same legal value the schema uses for "axis not applicable"; `150` is stored as `150.0` and never range-checked. The seed then replaces live reference data.
- **Enforce by** — Have the seeder shell out to the same `shared/rules` check the exporters use (or call the validator plugin) and `SystemExit` on any finding; add one fixture test with a typo'd and an out-of-range cell asserting a non-zero exit.
- **Status** — **Fixed.** `generate_sql_seed.py` now runs `shared/rules/axes.js` over all 11 328 axis cells before the first write: invalid cells print `file:row:column — rule: message`, exit 1 and leave `seed.sql` untouched; `--check-only` validates without writing, and `scripts/test_seed_axes.py` covers the empty / `N/A` / out-of-range branches plus a write-blocking case. The data needed no change: the seven CHR_19 "blanks" a first probe reported are the literal `N/A`, which `pandas.read_csv` had turned into NaN through its default `na_values` — the validation reads raw text for exactly that reason.

### F4 — medium — the migration directory is not the schema, and two migrations are untracked

- **What** — 10 migration files on disk, 8 tracked; the 10 reference tables the app cannot run without are created by the seed generator, not by any migration.
- **Where** — `theocompass-api/migrations/` (0009, 0010 untracked); `scripts/generate_sql_seed.py:146-214`.
- **Claim** — INVARIANTS.md:8 (*"Migrations live in `theocompass-api/migrations/`"*); README.md:118 (*"New tables need migrations first"*); `migrations/0009:7-8` (*"reset.sql never drops it … See the header of reset.sql"* — `reset.sql` has no header, 8 bare DROP lines).
- **Gap** — No check that the directory is clean, that every table has a migration, or that `reset.sql`'s drop list matches. `0009` cites documentation that does not exist.
- **Evidence** —
  ```
  $ ls theocompass-api/migrations | wc -l   → 10
  $ git ls-files theocompass-api/migrations | wc -l   → 8
  $ git status --short | grep migrations
  ?? theocompass-api/migrations/0009_source_refs.sql
  ?? theocompass-api/migrations/0010_selected_option_fk.sql
  ```
- **Blast radius** — **Silent.** A clone gets a schema without `source_refs` (the provenance feature) and without 0010; the on-disk suite reads the working tree, so it cannot see the difference.
- **Enforce by** — A tracked-file assertion in a check script (`git ls-files --error-unmatch migrations/*`) plus a "every `CREATE TABLE` in `generate_sql_seed.py` has a migration" grep test.
- **Status** — **Fixed.** `migrations/0011_reference_schema.sql` creates all ten reference tables (and `idx_dso_option`) with `IF NOT EXISTS`, so a blank database now has the schema after `migrations apply` and nothing to do on production; the seeder emits only `DELETE`/`INSERT`, and `scripts/test_seed_axes.py` fails if `DROP TABLE`/`CREATE TABLE` returns to it. `reset.sql` clears rows instead of dropping tables and now carries the header `0009` cites ("user data is never touched"), making that citation true. `test/schema.spec.ts` applies the migrations to an empty D1 and asserts the ten tables, both 0010 columns and the index — it fails against the pre-fix tree. Both migrations are tracked (0009/0010 landed with F1) and the tracked-file assertion is now part of `test_seed_axes.py`. The `multiselect` spec, which hand-rolled a third copy of the schema, now only writes fixture rows.

### F5 — medium — admin auth is 16 copy-pasted guards with no route-level assertion

- **What** — Authorisation is a per-handler call, not a table; a new admin route that forgets `hasValidAdminCode` is silently public.
- **Where** — `theocompass-api/src/{index,feedback,issue-reports,roadmap}.ts`, 16 call sites; regex dispatch at `index.ts:532-780`.
- **Claim** — `issue-reports.ts:370` and `feedback.ts:512` (*"Same lock as the roadmap editor"*); per-route tests asserting 401.
- **Gap** — Nothing enumerates mutating routes and asserts each one rejects a request without the code. The tests prove the guarded routes are guarded; nothing proves unguarded routes don't exist.
- **Evidence** — `$ grep -c hasValidAdminCode theocompass-api/src/index.ts` → `11`; routes are matched by ad-hoc regexes (`/^\/api\/admin\/denominations\/matrix$/` …), each repeating the same 4-line reject block.
- **Blast radius** — **Silent.** A future admin endpoint added without the block is writable by anyone; the suite stays green.
- **Enforce by** — A table-driven test that iterates every mutating `pathname`+method pair and asserts a 403/401 without `X-Admin-Code` — the guard then exists once, as data.
- **Status** — **Fixed.** F2 already collapsed the 16 guards into `adminGate` / `adminGateFromBody`; what remained was that nothing knew the route set. `test/admin-routes.spec.ts` now requests all ten `/api/admin/*` branches on a non-local host with `ADMIN_CODE` absent and expects `503 admin_code_unset`, and on localhost with the documented `mod` expects the gate to let them through. `scripts/check_admin_guards.py` (`npm run check:admin-guards`) parses the route literals out of `src/index.ts` and fails in both directions — a branch with no table row, a row with no branch — and fails when a branch's `if` block contains no gate call; removing one gate makes it exit 1 with the branch named.

### F6 — medium — "two places that must stay in agreement" has no test that compares them

- **What** — Tolerance and Certainty are computed in `build_precomputed.js` and again in the worker; the docs demand agreement, the suite tests one side.
- **Where** — `scripts/build_precomputed.js:383` (`computeToleranceScore`), `:416` (`computeCertaintyScore`, rounds to 3dp), `theocompass-api/src/axis-scores.ts:42` (`computeCertaintyAxis`, rounds to 1dp), `theocompass-api/src/index.ts:1216-1242` (tolerance, inline).
- **Claim** — METHODOLOGY_GUIDE.md:87-89: *"Both axes are computed in two places that must stay in agreement."*
- **Gap** — No test loads `build_precomputed.js`. `certainty-axis.spec.ts` imports only `../src/axis-scores`.
- **Evidence** — `$ git ls-files | xargs grep -ln build_precomputed` → README, docs, `changelog.generated.ts`, `generate_sql_seed.py`, `index.ts` — **no test file**. The two implementations already differ in rounding (`.toFixed(3)` vs `.toFixed(1)`).
- **Blast radius** — **Silent.** Denominations and users diverge on the same axis; matches shift by fractions that no one can attribute.
- **Enforce by** — A cross-check test comparing `computeCertaintyScore`'s output with `computeCertaintyAxis`'s on shared fixtures (and the same for tolerance), or a single shared module both import.
- **Status** — **Fixed, then corrected against the methodology document.** The arithmetic now lives once, in `shared/rules/axis-scores.js`. Both axes are affirmed-only weighted means that own their weights: tolerance `w = (1 + C) * (1 + |T - 2|^1.5)` (×25) and certainty `w = (1 + T) * (1 + |C - 1.5|^1.5)` (×100/3, midpoint 1.5 on the 0-3 scale) — certainty mirrors tolerance, and neither reads question priority. `scripts/build_precomputed.js` keeps only data adapters and imports the module; `theocompass-api/src/axis-scores.ts` delegates and applies the documented 1 dp API boundary (`toFixed(1)` on the unrounded `mean`); the inline 13th-axis loop in `theocompass-api/src/index.ts` is now `computeToleranceAxis`. Only the meaning of a blank cell stays caller-owned (an omitted slider is apathetic silence, `C = 0`, on the CSV side and the neutral midpoint, `2`, in the Worker), and the module header says so. `test/axis-scores.spec.ts` pins hand-computed vectors at 3 dp and asserts the API equals `round(mean, 1)`; `scripts/check_axis_single_source.py` (`npm run check:axis-source`) exits 1 when either consumer reintroduces its own arithmetic (verified by injecting `weightedSum += 1`, then restoring the file). Regenerating `precomputed/` after the correction changes `CertaintyScore` on 606 of 690 rows (mean +0.804, range -12.7...+8.1) and leaves `ToleranceScore` untouched; that directory is gitignored, so a "no git diff" proof of reproducibility is vacuous and is not claimed here.

### F7 — medium — `shared/rules` is "the only rule implementation" — and three copies of the label/axis sets agree only by luck

- **What** — The certainty labels, tolerance labels and 12 axis keys exist in `shared/rules/labels.js`, again in the validator's `schema.js`, and a display-ordered third time in the frontend's `_constants.ts`.
- **Where** — `shared/rules/labels.js:17-53` is now the only definition; `plugins/theocompass-validator/lib/schema.js:13-45` re-exports it; `frontend/app/christian-denominations/_constants.ts:312-318` derives the display order from it.
- **Claim** — INVARIANTS.md:7 (*"`shared/rules` is the only rule implementation; consumers do not copy rules"*); `labels.js:7-9` promises the rule logic reads the sets from there.
- **Gap** — Was: no equality check, three literal copies. Now: `schema.js` imports the shared sets and derives `AXES` from `AXIS_KEYS` (aliases stay plugin-local), `_constants.ts` imports the canonical set and reverses it for display, and the plugin test suite asserts the parity, so a drift fails `node --test` instead of reaching the edge as a 422.
- **Evidence** —
  ```
  $ node --input-type=module -e '… compare …'
  certainty equal: true
  tolerance equal: true
  axis keys equal: true
  ```
  Equal **today**, in an untracked comparison I wrote; no repository check does this, and the frontend's order (`["Not Sure","Leaning","Pretty Sure","Certain"]`) deliberately differs.
- **Blast radius** — **Silent.** Adding or renaming a label in one file makes the admin form accept a value the quiz never sends (or vice versa) with a 422 at the edge.
- **Enforce by** — `plugins/theocompass-validator/test/validator.test.mjs` — `one definition of the label and axis sets` (2 tests): schema's `CERTAINTY_VALUES`/`TOLERANCE_VALUES` deep-equal the shared arrays, and `AXES.map(canonical)` deep-equals `AXIS_KEYS` with every alias retained. The frontend copy is gone, so there is nothing left to grep.
- **Status** — **Fixed.** Derived, not tested-in-parallel: the plugin schema and the frontend constant are now views of `shared/rules/labels.js` (`schema.js` keeps its public export names). The plugin test suite's own fixture `AXES` literal is also gone (it imports `AXIS_KEYS`), so an axis added to the master fails the validator tests until its aliases are declared.

### F8 — medium — the changelog gate is red today and nothing runs it

- **What** — The committed changelog snapshot is stale; `changelog:check` exists but is invoked by no script, hook or build.
- **Where** — `scripts/build_changelog.mjs:20-28` (*"`--check` turns the staleness into a red build once someone wires it up"*); `frontend/package.json:11`.
- **Claim** — README.md:236-239 (*"After a push, `cd frontend && npm run changelog` in the same commit"*).
- **Gap** — Was: the Pages build command regenerates the deployed page, so staleness was invisible in production and nothing checked the commit; and under `--check` an empty history (shallow clone) exited **0**, turning "could not verify" into "current". Now: `frontend`'s `build` script runs `changelog:check` first (local builds go red), the empty-history case exits 1 under `--check`, and the snapshot is regenerated in the same commit.
- **Evidence** — Before: `$ cd frontend && npm run changelog:check` → `changelog: 180 entries …` / `snapshot is stale…` → **exit 1**. After: same command → `192 entries (181 product, 11 housekeeping)` / `snapshot already current` → exit 0; `frontend` `build` → exits 0 after the check and `next build --webpack`.
- **Blast radius** — **Loud if run, silent otherwise.** The audit tool found it red on the first try; the deploy path hides it.
- **Enforce by** — `frontend/package.json` `build` = `node ../scripts/build_changelog.mjs --check && next build --webpack`, so `npm run build` fails on a stale snapshot. The Pages command keeps regenerating (a deploy must never fail on its own history), so the gate lives where a contributor sees it.
- **Status** — **Fixed.** Snapshot regenerated (192 entries; was 180), `npm run changelog:check` exits 0, `npm run build` runs the check and completes, and an unverifiable history now exits 1.

### F9 — medium — `INVARIANTS.md` §4 was an unfilled placeholder, and `AGENTS.md` makes the file authoritative

- **What** — At audit time the fourth invariant was `"<fill in — e.g. "PR to main, no direct pushes">"` while README:222-224 states real branch rules. **Corrected after investigation:** the governance commit that landed this document (`799ec8c`) also filled that line in, so the row was stale the moment it was committed and stayed wrong for two days — a good example of a claim about the repo that nothing checks.
- **Where** — `INVARIANTS.md:9-10` then; `INVARIANTS.md:9` now (the branch/PR rule).
- **Claim** — root `AGENTS.md` (*"Read it before planning any change, and treat a conflict … as a stop condition"*).
- **Gap** — The file is load-bearing by policy. The live gap is a regression one: nothing stops a `<fill in` or `TODO` from coming back, and nothing checks this document's own claims against the repository.
- **Evidence** — `$ git log --oneline -- INVARIANTS.md` → `799ec8c chore(governance): split agent policy, fill invariants, record foundations audit`; `$ sed -n '9p' INVARIANTS.md` → `- Branch/PR: short-lived branches off `main` (`feat/`, `fix/`, `chore/`), merged via `--no-ff`; no direct pushes to `main`.`
- **Blast radius** — **Silent.** An agent follows a rule that does not exist, or invents one.
- **Enforce by** — `plugins/theocompass-validator/test/invariants.test.mjs` (node:test, runs with `npm test` in that folder): no `<fill in` / `TODO` / `TBD` / `FIXME`, at least four non-empty bullet invariants.
- **Status** — **Fixed.** The placeholder was already gone through `799ec8c`; the regression guard is new (2 tests, plugin suite 28 → 30). It lives in the validator's suite, so an API-only or frontend-only run will not see it.

### F10 — medium — the roadmap generator's two invariants are unenforced by any test

- **What** — "The upsert never writes `status`" and "`updated_at` moves only when content changed" are implemented correctly, but no test covers them and the Python has no harness.
- **Where** — `scripts/generate_roadmap_seed.py:112-128`.
- **Claim** — README.md:110-114.
- **Gap** — Zero test coverage for any of the four Python generators; the property lives in the shape of a SQL string nobody asserts.
- **Evidence** — `$ git ls-files | grep -E 'test.*\.py|\.py.*test'` → none; `generate_roadmap_seed.py:118` `update = [f"{column} = excluded.{column}" for column in content_columns]` with `status` appended only under `--reset-status`.
- **Blast radius** — **Silent.** A refactor that adds `status` to `content_columns` re-dates and resets every moderator edit on the next sync.
- **Enforce by** — `scripts/test_roadmap_seed.py`, wired into `npm run data:check`: drives the generator into a temp dir and executes its SQL against a temp SQLite database built from `0002_roadmap.sql`. Asserts `status` never appears in the `ON CONFLICT … SET` list, an unchanged re-run leaves a patched `status` and `updated_at` alone, a content change moves only that row's date, `--reset-status` overwrites deliberately, and two runs over `data/roadmap.json` are byte-identical.
- **Status** — **Fixed.** 6 assertions pass; proven to fail by temporarily adding `status` to `content_columns` ("status is watched by the CASE") and by making `updated_at` unconditional, then reverting. `npm run data:check` (via `.venv/bin/python3`) now runs it after the axis and migration checks and passes.

### F11 — low — the design ratchet is wired to nothing (but fails loudly when it can)

- **What** — `check:tokens` exists, passes, and is invoked by no CI, hook, or build step.
- **Where** — `frontend/package.json:12`; `scripts/check_design_tokens.mjs`.
- **Claim** — `docs/DESIGN_SYSTEM.md` cites `check:tokens` as what keeps the system honest (8 references).
- **Gap** — No invoker. The baseline is `{}` (empty), so the ratchet is at its floor: every class today is legal.
- **Evidence** — `$ npm run check:tokens` → `design tokens: 0 pinned occurrences, no regressions` (exit 0); the missing-baseline branch is **loud** (`catch { console.error("no baseline…"); process.exit(1) }`, lines 349-353), so the "empty baseline silently passes" seed does *not* apply here. `$ git ls-files | xargs grep -n 'check:tokens'` → docs and README only.
- **Blast radius** — **Loud when run.** Drift accumulates exactly as it did before the ratchet existed.
- **Enforce by** — `frontend/package.json:7` runs it in `build`, between the changelog check and `next build`.
- **Status** — **Fixed.** `npm run build` now prints `design tokens: 0 pinned occurrences, no regressions` before `next build` (full build exit 0). The earlier false assumption is recorded above: the missing-baseline path is loud, so the audit's "empty baseline" seed was wrong for this check.

### F12 — low — `/api/dev/profile` is a public, unauthenticated production route

- **What** — A dev-only endpoint that returns a denomination's per-question answer profile is live in production with no env gate and no auth.
- **Where** — `theocompass-api/src/index.ts:297`; called from `frontend/lib/api.ts:109` and `_QuizController.tsx:1012`.
- **Claim** — README.md:294-306: dev tools are "hidden in the UI" and "intended for testing purposes only".
- **Gap** — The hiding is client-side only; the route has no `ENVIRONMENT`/auth check.
- **Evidence** — `if (url.pathname === '/api/dev/profile' && request.method === 'GET')` — no `hasValidAdminCode`, no env branch.
- **Blast radius** — **Silent, low value.** It serves reference data already reachable via `/api/alignment`; the real cost is a permanent dev surface in the production bundle.
- **Enforce by** — `isLocalRequest` guards the route; `test/admin-gate.spec.ts` asserts 404 on a deployment host before any D1 query, 400 without `id` on localhost, and the DB path on localhost.
- **Status** — **Fixed.** `src/index.ts:297-305` returns `404 { error: "Not found" }` for a non-local host; `isLocalRequest` is now exported from `roadmap.ts:73`. Three new tests (admin-gate.spec.ts, 5 → 8) prove the split, and the modal's existing non-ok branch renders the 404 as an error card.

### F13 — low — the exporters' "byte-identical for an unchanged export" claim is untested

- **What** — The strongest guarantee in the export bridge is asserted in prose and nowhere else.
- **Where** — `scripts/export_scoring_csv.py` (`csv_text`, `sheet_text`), `export_denominations_csv.py`, `export_questions_csv.py`.
- **Claim** — README.md:44-51: *"leaves an unchanged export byte-identical to the committed file."*
- **Gap** — No test. The scripts also *parse other modules' source* with regex (`AXIS_KEYS` out of `labels.js:68`, `QUIZ_CATEGORY_LABELS` out of `_constants.ts:92`) — a rename fails loudly, which is good, but the byte-identity property has no check at all.
- **Evidence** — `raise ExportError('AXIS_KEYS not found in shared/rules/labels.js')` (line 68) proves the coupling; no test file references any exporter.
- **Blast radius** — **Silent.** A formatting change (float repr, spacing preservation) rewrites 230 rows of a source-of-truth export and looks like a data edit.
- **Enforce by** — `scripts/check_export_roundtrip.py`, wired as `npm run data:export-check`: copies `data/` into a temp dir, points each exporter's `DATA_DIR` there, runs it for real against local D1, records every `write_csv`/`write_tsv` call, and compares the written bytes with the committed file. `--data-dir` points the comparison at a copy for the failure proof.
- **Status** — **Fixed.** All six written files are byte-identical (scoring 2, questions 2, denominations 1 TSV + 1 CSV), exit 0; a copy with one trailing space on line 2 of the scoring sheet fails with the first differing line, exit 1, and the repository's `data/` is never touched.

### F14 — low — `data:sync-local` on a fresh clone wipes first and fails second

- **What** — The sync runs migrate → reset (drops) → seed, and the seed files are gitignored and absent on a clone.
- **Where** — `theocompass-api/package.json:26`; `.gitignore:31-33`.
- **Claim** — README.md:118: `data:sync-local` runs migrations, reference seed and roadmap seed "in one go".
- **Gap** — No precondition check that `seed.sql` / `roadmap_seed.sql` exist before the destructive `reset`.
- **Evidence** — `"data:sync-local": "npm run db:migrate-local && npm run db:reset-local && npm run db:seed-local && …"`; `git ls-files theocompass-api/*.sql` → only `reset.sql` and `feedback_seed.sql`.
- **Blast radius** — **Loud, local only.** The local D1 is emptied, then `wrangler … --file=./seed.sql` errors on a missing file.
- **Enforce by** — `scripts/check_seed_inputs.py`, prepended to `db:reset-local` **and** `db:reset-remote`: both require `seed.sql` and `roadmap_seed.sql` to exist, be non-empty and start with `INSERT`, and print the rebuild command per missing file. Because `data:sync-local`/`-remote` call the reset scripts, every caller is guarded, not just the documented one.
- **Status** — **Fixed.** Guard exits 0 on the checkout; `--root /tmp/tc-empty` exits 1 naming both files and their generators, before any `wrangler` call runs (`db:reset-local` now begins with the guard).

### F15 — low — published commit messages: the scrubbing is implemented, never tested

- **What** — "no author emails on the page" and "chore/ci/build collapse into Housekeeping" are done in code with no test.
- **Where** — `scripts/lib/changelog-commits.mjs:43,62,204`.
- **Claim** — README.md:230-234.
- **Gap** — `DROPPED_TRAILER` and `HOUSEKEEPING_TYPES` are exactly the kind of constant that a later edit inverts; nothing would notice.
- **Evidence** — `const DROPPED_TRAILER = /^(Co-authored-by|Signed-off-by):/i;` and the comment at :204 *"Author emails are never carried over"* — no test file references `changelog-commits.mjs`.
- **Blast radius** — **Silent**, public page.
- **Enforce by** — `scripts/test-changelog-commits.test.mjs` (node:test, wired into the frontend `build` after `build_changelog --check`): pins `HOUSEKEEPING_TYPES` to exactly `chore/ci/build`, the four `NOISE_MERGE` prefixes against a content merge, the two dropped trailers on a body with no blank line before them (the only shape that could leak into `lead`), the absence of any author field on the entry, `Tasks:` resolution with an unresolved token, the epoch date fallback, and conventional prefix parsing.
- **Status** — **Fixed.** 7/7 pass; each rule is proven to bite by mutation: collapsing the housekeeping set fails the first test, replacing `DROPPED_TRAILER` fails the trailer test (an earlier, weaker fixture with a blank line before the trailer did *not* fail — the opening-paragraph rule hid it). `npm run build` now runs the test before `next build` and exits 0.

### F16 — medium — regenerating `seed.sql` from unchanged data produced a different file

- **What** — the seeder iterates the question columns from a Python `set`, whose order is hash-randomised per process, so two runs over the same master emit the same statements in different orders.
- **Where** — `scripts/generate_sql_seed.py:454` (`q_ids = set()`) and the loop below it.
- **Claim** — the pipeline is treated as reproducible: `compute_dataset_version()` is a hash meant to identify one dataset, and the outbound side is reviewed for "byte-identical for an unchanged export" (F13).
- **Gap** — nothing checked that regeneration is stable. `dataset_version` hashes the *source* files, so an unchanged version with a different `seed.sql` was invisible.
- **Evidence** — `python3 scripts/generate_sql_seed.py` twice in a row: `8d9e4bac…` then `231d6b90…`; `diff` between the two runs showed 20 854 changed lines while `diff <(sort a) <(sort b)` was empty (same 16 102 statements).
- **Blast radius** — **Silent.** Every regeneration rewrites ~13% of the file, so a diff review cannot tell a data change from noise, and a damaged seed looks exactly like a healthy one.
- **Enforce by** — Sorted iteration, plus a check that two generations are byte-identical.
- **Status** — **Fixed.** `for q_id in sorted(q_ids)`; two consecutive runs now hash `35cb4bcd…`, and `data:sync-local` re-applied the file (16 097 statements, DB counts unchanged).

### F17 — medium — the user-side tolerance importance curve disagreed with the document and the calibration engine

- **What** — the 13th axis weights each side by `T_amp_side(T)`, but the Worker used a 0.4 slope while the methodology document and `build_precomputed.js` use 0.625.
- **Where** — `theocompass-api/src/index.ts:873` before the fix, now `:875` (`0.5 + ((4 - T) * 2.5 / 4)`) against `scripts/build_precomputed.js:237` (`0.5 + (4 - T) * (2.5 / 4)`).
- **Claim** — Methodology v2.0 §III.2 defines `T_amp_side(T) = 0.5 + (4 - T) x (2.5/4)` (restated in the step-4 rejection penalty); F6's premise was that the two sides only differed in rounding, so a formula-level difference was not suspected.
- **Gap** — nothing compared the Worker's curve with the precompute engine's: `test/axis-scores.spec.ts` tests the shared arithmetic on explicit `(C, T)` samples, but the importance curve lived inline in `index.ts` and never reached a shared module or a test.
- **Evidence** — pre-fix line, read before editing: `const tolAmp = (T: number) => 0.5 + ((4 - T) / 2.5);` (was `index.ts:873`, now `:875` after the fix). The document and `scripts/build_precomputed.js:237` both give `0.5 + (4 - T) * (2.5 / 4)`. At `T = 0` that is 2.1 versus 3.0 - 43% more importance for a dogmatic answer.
- **Blast radius** — **Silent.** A user's Tolerance Score and derived coordinates shift by up to a few percent, enough to reorder near-tied traditions, with no failing check anywhere.
- **Enforce by** — Either move the curve into `shared/rules/axis-scores.js` beside the weights, or a table test asserting `tolAmp(0) = 3.0`, `tolAmp(2) = 1.75`, `tolAmp(4) = 0.5`.
- **Status** — **Fixed.** `T_amp_side` now lives in `shared/rules/axis-scores.js` as `toleranceImportance` (0.625 slope, neutral fallback 1.75), re-exported by `theocompass-api/src/axis-scores.ts`; `index.ts` uses it for both the pairwise importance and the per-side weighting. `test/axis-scores.spec.ts` pins the table (`T = 0` → 3.0, `1` → 2.375, `2` → 1.75, `3` → 1.125, `4` → 0.5) and the missing-slider fallback, so the curve cannot drift from the document again.

## Candidates already visible at the plan gate

Reproduced verbatim from the plan-gate reply, written before the audit ran. The audit confirmed the first; the other four remain observations about the same governance surface.

1. **A re-seed deletes what migration 0010 claims is preserved.** `migrations/0010:14` says `denomination_selected_options` survives a re-seed; `scripts/generate_sql_seed.py:138` emits `DROP TABLE IF EXISTS denomination_selected_options` and recreates it without `answer_option_id`/`answer_option_ids`. D1 records 0010 as applied, so it never re-runs. Silent schema regression on every `data:sync-*`.
2. **`reset.sql` has no header, but `migrations/0009:8` cites "the header of reset.sql"** for the invariant that user tables are never dropped — and `reset.sql:1` drops a table 0010 says is preserved.
3. **Two of ten migrations are untracked** (`0009_source_refs.sql`, `0010_selected_option_fk.sql`), along with ~35 other working-tree files, while the test suite reads the on-disk migrations. The committed repo is not the tested repo.
4. **`INVARIANTS.md` §4 is a literal placeholder** (`<fill in — e.g. "PR to main, no direct pushes">`) while README:222-224 states real branch rules. The four invariants are the whole enforcement doctrine, and one of them does not exist.
5. **No CI and no hooks**: both checks are now wired into `frontend`'s `build` (F8, F11), so a stale changelog or an off-system class fails a local build — but there is still no CI and no hook, so only someone who runs the build sees it. The missing-baseline path was already loud (`check_design_tokens.mjs:349-353`).

## What I did not look at

- **`legacy/app.js`** — dead single-file ancestor; no import path from any build. Only checked for inbound imports (none).
- **`.serena/`, `.vscode/`, `.venv/`, `.DS_Store`** — tooling state, not repo rules.
- **`data/*.csv|tsv` cell contents** — I audited the parsers and validators that constrain them, not 230×107 cells.
- **`data/TheoCompass Roadmap.xlsx`, `data/reddit_digest.json`, `precomputed/*`** — binary/provenance/untracked artifacts.
- **CSS and Tailwind beyond the token rules** — pixel work is a design review, not an enforcement audit.
- **Cloudflare account state** — Pages build settings, the D1 remote database, KV contents, whether `ADMIN_CODE` is actually set in production. Not inspectable read-only; F2 is therefore `UNVERIFIED` at the deployment layer.
- **`wrangler types` freshness** (`worker-configuration.d.ts` vs `wrangler.jsonc`) — regenerating is a write; R22 is `UNVERIFIED`.
- **The three DSH plugins' runtime behaviour** — only their unit tests and the source-level claims.
- **`scripts/reddit_digest.mjs` selection rules and `docs/DEVELOPER_GUIDE.md` §15**, **`scripts/extract_strings.py`**, **`scripts/tSNE_taxonomy_script.py`** — prose-only manual steps with no check I could falsify statically.
- **Frontend UI behaviour** — no browser; the admin editors, quiz, `/changelog` and `/roadmap` rendering are unaudited. Their APIs are covered.
- **`frontend/app/sitemap.ts`** — orphan-route claims would need a crawl.

**Consider** — The export round-trip (D1 → CSV → byte diff) is now a deterministic check rather than a property test; if the schema grows, property-based generation over answer-option subsets would be the next step.

**Risk** — The working tree is dirty (48 modified/untracked paths, including the two newest migrations and 12 new test files), so "enforced" is measured against **on-disk code**, not against what a clone of `main` would contain. Nothing was reconciled or written; no remote state was inspected.

## Completion report

```text
Status: PASS
Result: 15 findings — 3 high / 7 medium / 5 low; Candidate 1 confirmed (F1); 40-claim checklist audited against on-disk code
Changed: none
Checks: cd theocompass-api && npm test -> exit 0, 20 files / 233 tests; plugins npm test x3 -> exit 0, 15/15/26; frontend npm run check:tokens -> exit 0, 0 pinned; frontend npm run changelog:check -> exit 1, snapshot stale; node label/axis equality probe -> all true (untracked probe, no repo check)
Skipped: git-level/remote verification (ADMIN_CODE in production, Pages settings, wrangler types), browser UI, Python generators never executed (mutating), legacy/app.js
Risk: measured against a dirty working tree (48 paths), not against a clean checkout; 10 migrations on disk vs 8 tracked means the committed repo differs from what was tested
```

## Follow-up review (2026-12-13)

An independent read-only review of the 17 fixes found two blockers and four residual gaps. All six are now closed in the tree:

- **Blocker 1 — the plugin suite was red at HEAD.** F1 moved the DDL into `migrations/0011` and made `seed.sql` rows-only, but `plugins/theocompass-d1-schema/test/queries.test.mjs` still applied the seed to an empty `node:sqlite` database (`no such table: denomination_selected_options`). It now applies `migrations/*.sql` in order before the seed, like `test/setup.ts` does (15/15 pass).
- **Blocker 2 — a clean checkout of HEAD failed `npm run build`.** The docs commit `bc12f66` landed after the last snapshot refresh, so `changelog --check` exited 1. Snapshot refreshed; the gate was working as designed.
- **`check_admin_guards.py` could be satisfied by a comment.** A gate written as `// adminGate(request, env, corsHeaders)` passed both the substring window and the call count, and a branch written as `if (url.pathname === '/api/admin/…')` was invisible to all three checks. The guard now ignores comment lines and fails on any `/api/admin/` path literal that is not one of the parsed routes (both proved with `/tmp` fixtures).
- **F17 was incomplete.** `scripts/build_precomputed.js` still carried its own `tolAmp`/`certAmp`. Both amplitudes now come from `shared/rules/axis-scores.js` (`toleranceImportance`, new `certaintyImportance`); `precomputed/` regenerates byte-identically, and `check_axis_single_source.py` fails if either helper is redefined.
- **F1's property had no test.** `test/schema.spec.ts` now asserts, against the inlined `seed.sql`, that it contains no `CREATE`/`DROP TABLE|INDEX`, inserts into `denomination_selected_options`, and re-derives both 0010 columns (mutation-proved by appending a `CREATE TABLE`).
- **`data:check` needed an undocumented environment.** `requirements.txt` pins `pandas==3.1.1` and the README names the venv step; a bare `python3` fails the gate before it tests anything.

Still true and deliberately not changed: the guards are local (no CI, no hooks), and the route guard is a text heuristic — a route created by a mechanism other than the two shapes it parses would need the spec table updated by hand.
