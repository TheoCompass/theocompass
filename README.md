# TheoCompass Data Architecture & Workflow 

Welcome to the data management hub for TheoCompass. This architecture is powered by a hybrid **Cloudflare D1 Relational Database** and **Cloudflare KV Cache**, ensuring massive multi-dimensional theological calculations run instantly at the edge.

**👋 Are you a developer contributing to the project?**
Start by reading our [Developer Architecture Guide](./docs/DEVELOPER_GUIDE.md) to understand the tech stack, data flow, and current state of the backend. Then, read the [Methodology Guide](./docs/METHODOLOGY_GUIDE.md) to understand the 14-axis scoring algorithm that powers the quiz results. For a high-level summary of the whole quiz (developer view + quiz-taker view), see the [Quiz Overview](./docs/QUIZ_OVERVIEW.md).

This document outlines the streamlined workflow that pushes theological data
updates from the admin authoring tool, through the exported master files in
`/data`, to the live production database, plus the local DeepSeek Harness
plugins that validate and draft that data.

---

## The 4-Step Update Workflow

The **admin tool is the authoritative authoring surface**. Make theological
tweaks, typo corrections, and new denominations/questions at
`/admin/questions` and `/admin/denominations`, then export the six masters
from D1 and run the pipeline. Run the validator plugin (see
[Developer Plugins](#developer-plugins-deepseek-harness)) after Step 1 and
before Step 2; it catches export defects that would otherwise surface as a bad
seed.

### Step 1: Author in the Admin Tool, then Export the Six Masters from D1
Edit through the admin tool, which saves directly to D1. Then run:

```bash
npm run masters:export     # reads remote D1; writes all six files together
git diff -- data/           # review every exported cell before running the pipeline
```

`masters:export` reads the normalized D1 tables and projects all six masters.
It runs every D1-backed question, scoring and denomination row through the
applicable `shared/rules` validators, and refuses to write **any** file if
one row fails. Families has no shared validator; the exporter checks that its
required names are non-empty and unique. On success it stages every file
before replacing; a write failure restores the files already replaced.
Restoration is best effort: if a backup cannot be written, the complete new
file is left untouched and the partial recovery path is reported; if writing
the replacement fails, the complete backup is retained for recovery.
Separate files cannot be swapped in one filesystem transaction, so a process
kill can leave a mixture of complete old/new files until the next export.
It prints added/removed/changed rows and before/after SHA-256 hashes per file;
a clean run prints `no changes` and leaves every byte identical. Use
`npm run masters:export -- --dry-run` for the report without writes,
`-- --local` to read the local D1, or
`-- --file scoring --file hidden` to export a subset after a targeted edit.

**The CSV could not be a source of truth: it is now an export format.**
Editing a file in `/data` by hand is overwritten by the next
`npm run masters:export`. Author in the admin tool, export, and review
`git diff -- data/`.

**Required Files:**
- `TheoCompass (v2.0) - QUESTION_MASTER.csv`
- `TheoCompass (v2.0) - Hidden Dimensions.csv`
- `TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv`
- `TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv`
- `TheoCompass (v2.0) - QUIZ_SEQUENCE.csv`
- `TheoCompass (v2.0) - FAMILIES.csv`

All six files are now exported, including `QUIZ_SEQUENCE.csv`'s mode and
display-order columns from `questions`. The exporter keeps workbook-only
annotations (for example the question-master rank/provenance columns and the
denomination sheet's founding-century/proponent columns) when they have no D1
column; those are the only fields still edited outside the admin tool. The
denominations answer cells use the canonical `", "` join stored in
`denomination_selected_options.answer_text`, and every answered triplet has
answer, certainty, and tolerance together.

Two reviewed legacy shapes are narrow compatibility exceptions so the current
workbook is a no-op: the 93 reference questions in the exporter's explicit
optionless allowlist have no options, and 39 named denomination/question pairs
carry old certainty/tolerance labels with no D1 answer row. The exporter
preserves those 39 workbook cells byte-for-byte; any other unanswered pair
exports an empty answer, certainty and tolerance triple. New zero-option
questions still fail validation. These are legacy data, not a way to author
through the workbook.

The former `scoring:export`, `questions:export`, `denominations:export`, and
`data:export-all` npm commands remain compatibility aliases into the one
exporter (`scoring:export` runs the thin `scripts/export_scoring_csv.py`
wrapper for scoring + hidden dimensions); use `masters:export` for the normal
all-six workflow.

The Python pipeline and check steps need pandas from `requirements.txt`:
`python3 -m venv .venv && .venv/bin/pip install -r requirements.txt`, then
activate that venv (or call `.venv/bin/python3` directly) before any
`data:check` / `data:sync-remote` command. `masters:export` itself is
stdlib-only. A bare `python3` without pandas fails `npm run data:check` before
it tests anything.

#### Legacy path: Google Sheets and hand-edited masters
The historical instruction was to edit master Google Sheets and
export/overwrite the files in `/data`. Keep this only as the legacy path:
Google Sheets and hand-edited CSVs are **not** an authoring surface now. A
master file edited that way will be overwritten by the next
`npm run masters:export`. Move any such change into the admin tool first; the
CSV is the export format that feeds the pipeline, not the source of truth.

### Step 2: Run the Math Precompute Engine
Because the multi-dimensional alignment math is too complex for real-time SQL generation and requires strict Euclidean distance mapping, we run a Node.js script to calculate the baselines and format the JSON objects.

```bash
node scripts/build_precomputed.js
```
**What this does:** 
- Reads the raw master exports.
- Calculates theological distances (accounting for certainty/tolerance/silence mechanics).
- Outputs the results into the `/precomputed` folder (importantly, `denomination_profiles.json` and `denomination_mode_summary.csv`).

### Step 3: Generate the SQL Seed File
Next, we convert the raw master exports and the precomputed math into a massive list of relational database commands.

```bash
python scripts/generate_sql_seed.py
```
**What this does:**
- Drops existing tables to prevent schema mismatch errors.
- Rebuilds the tables, parsing formatting and handling split answers (`denomination_selected_options`).
- Generates a massive `seed.sql` file that drops **directly into the `theocompass-api` folder**.

### Step 4: Push the Update Live!
Finally, run the existing sync command, which executes the generated seed
against D1 and uploads the precomputed JSON profiles to KV (it also runs the
migrations and roadmap seed).

**For Local Testing:**
```bash
cd theocompass-api
npm run data:sync-local
```

**For Production (Live Website):**
```bash
cd theocompass-api
npm run data:sync-remote
```

🎉 **Boom. Your frontend API instantly reflects the new theological data. No frontend redeploy required.**

### Step 5 (occasional): The Roadmap

`data/roadmap.csv` is the roadmap's source of truth — one line per row of the original
sheet, same six columns (ID, Task Name, Description, Type, My Role, Progress). Edit it
directly, then rebuild:

```bash
python3 scripts/build_roadmap_json.py      # csv   -> data/roadmap.json
python3 scripts/generate_roadmap_seed.py   # json  -> theocompass-api/roadmap_seed.sql
cd theocompass-api && npm run db:seed-roadmap-local   # or -remote
```

`data/TheoCompass Roadmap.xlsx` is provenance, not a step. Only when the spreadsheet
itself has changed do you re-export it:

```bash
python3 scripts/export_roadmap_csv.py      # xlsx -> data/roadmap.csv (overwrites)
```

The generated upsert never writes a task's `status`, so statuses changed on `/roadmap`
survive a content re-sync; pass `--reset-status` to the generator only when you want the
sheet's statuses to win again. It also bumps `updated_at` only for rows whose content
actually changed, so an unchanged re-run is a true no-op and a sync cannot re-date a
status edit. Details in `docs/DEVELOPER_GUIDE.md` §9.

**New tables need migrations first.** `roadmap_phases`, `roadmap_tasks` and the extra
`quiz_events` columns arrive through `npm run db:migrate-local` / `npm run db:migrate-remote`;
`data:sync-local` / `data:sync-remote` run the migrations, the reference seed and the roadmap
seed in one go.

---

## Developer Plugins (DeepSeek Harness)

`/plugins` contains three local DeepSeek Harness (DSH) tool bundles. A bundle is a small local package (`package.json`, `index.js`, `cordis.patch.yml`) that registers tools with the harness; it is not an npm dependency of the app. They are **developer tooling**, not application code: the Next.js frontend and the Cloudflare Worker never import them, and installing or changing a plugin requires no site or API deploy. They make the data workflow above checkable from the same harness session where you edit the exports. The plugins are optional — `build_precomputed.js` and `generate_sql_seed.py` remain the source of truth — but they catch problems before those scripts turn them into a seed.

| Bundle | Tool(s) | What it is for |
| --- | --- | --- |
| `theocompass-validator` | `validate_theocompass_csv` | Strict RFC 4180 parsing plus the cross-table rules that tie the master exports together: answer/option pairing, question and family references, certainty and tolerance labels, active descriptions, and axis values. |
| `theocompass-draft` | `draft_denomination` | Drafts a denomination from caller-supplied allow-lists and returns the draft with every violation. It has no D1 client and no write path. |
| `theocompass-d1-schema` | `tc_dataset_summary`, `tc_audit_denominations`, `tc_audit_selected_options`, `tc_stale_denominations` | Read-only Cloudflare D1 audits: dataset version and row counts, quick-mode coverage, selected-option integrity, and stale compass coordinates. |

### Install the bundles

Install each bundle once in a DSH session, passing its absolute path. Replace `/path/to/TheoCompass` with this checkout's location:

```
plugin_manager install_bundle /path/to/TheoCompass/plugins/theocompass-validator
plugin_manager install_bundle /path/to/TheoCompass/plugins/theocompass-draft
plugin_manager install_bundle /path/to/TheoCompass/plugins/theocompass-d1-schema
```

Each bundle's `cordis.patch.yml` inserts exactly one plugin row. Do not add a second `insert` for the same id — override the existing row in your own profile patch instead, for example to pin a draft model or point the D1 audits at a staging database.

### Validate an export

```
validate_theocompass_csv({
  filePath: "data/TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv"
})
```

Relative paths resolve against the session working directory. The tool recognises the dataset from its **header row**, not its file name, and finds sibling exports in the same folder, its `data/` child, and the parent's `data/` folder. `ok: true` means zero errors. Each finding carries the physical line, the column as written, a stable rule id, and a message naming the offending value; the list is capped at 500 with the true total in `summary`.

### Draft a denomination

```
draft_denomination({
  denominationName: "Grace Fellowship",
  questionIds: ["CHR_01", "SAL_01"],
  allowedFamilies: ["Baptist"],
  allowedCertainty: ["Certain", "Pretty Sure", "Leaning", "Not Sure"],
  allowedTolerance: ["Discerning", "Charitable", "Extremely Accepting", "Opposed", "Salvation issue"]
})
```

All five arguments are required. The tool makes one model call and returns `{ draft, violations }`; it reports bad values rather than silently mapping them, and every requested `question_id` must appear exactly once. Missing and duplicate ids are violations. Review the draft and persist it through the normal export → precompute → seed path — the plugin never writes to D1.

### Audit D1

Set the two Cloudflare credentials before launching the harness. They are read at call time and never stored in plugin config:

```
export CLOUDFLARE_ACCOUNT_ID="<32-hex account id>"
export CLOUDFLARE_D1_TOKEN="<read-only D1 token>"
```

The bundle patch targets the production database id already declared in `theocompass-api/wrangler.jsonc`. Then call:

- `tc_dataset_summary()` — `app_meta.dataset_version` and row counts for the seven schema tables.
- `tc_audit_denominations()` — active denominations, answer counts, and quick-mode gaps.
- `tc_audit_selected_options()` — selected `answer_text` values with no matching option for the same question (at most 100 rows, with `truncated`).
- `tc_stale_denominations()` — active denominations missing quick-mode compass coordinates.

All four run fixed `SELECT`s and accept no SQL; they cannot modify the database.

### Run the plugin tests

```
for p in plugins/theocompass-*; do (cd "$p" && npm test); done
```

---

## Folder Architecture

- **`/docs`**: Contains developer onboarding and architecture documentation.
- **`/data`**: Contains the raw, source-of-truth CSV and TSV exports.
- **`/scripts`**: Contains the Node.js and Python ETL pipeline scripts.
- **`/precomputed`**: Temporary cache folder generated by Step 2. **Git-ignored** — regenerate with `node scripts/build_precomputed.js`; never commit it.
- **`/theocompass-api`**: The Cloudflare Worker codebase. This serves endpoints like `/api/calculate` and `/api/dev/profile` directly to the Next.js frontend by querying D1 and KV.
- **`/plugins`**: Local DeepSeek Harness tool bundles for validating the master exports, drafting denominations, and auditing D1. Developer-only — not part of the website or Worker build.

---

## Git Workflow

The local folder `D:\TheoCompass\theocompass-web` **is** the git repository, linked directly to [GitHub](https://github.com/TheoCompass/theocompass). There is no manual copy / OneDrive step any more — edit locally, test, commit, push.

**Branches**
- `main` is the trunk and is what Cloudflare deploys. Keep it working.
- Do work on short-lived branches (`feat/…`, `fix/…`, `chore/…`), merge into `main`, then delete them.
- Milestones live as tags, not branches: `beta-launch`, `archive/pre-monorepo-scaffold`.

**Daily loop**
```bash
git switch -c feat/my-thing
# edit files / run `npm run dev` / test
git add -A && git commit -m "feat: my thing"
git switch main && git merge --no-ff feat/my-thing && git push
git branch -d feat/my-thing
```

**Commit messages are published.** `/changelog` is generated from them, so the
message is the release note — write it for a reader, not for the diff:

- Start with a conventional type (`feat`, `fix`, `perf`, `docs`, `refactor`, `chore`, `ci`,
  `build`), an optional scope, and a subject in the imperative that says what changed and why
  it matters: `feat(export): keep the card legible at 1080px`. `chore`/`ci`/`build` and the
  merge commits GitHub writes itself are collapsed into a "Housekeeping" block, so a commit
  that changes what a reader can do should not be labelled `chore`.
- The body is published too (behind a "Why it changed" disclosure). Blank line after the
  subject, prose paragraphs, no author emails — the page strips `Co-authored-by` and
  `Signed-off-by` and never prints an address.
- To pin a commit to the roadmap, add a trailer: `Task: p1-03`, or several at once
  (`Tasks: 1.3, p2-07`); both the task id and the sheet's numbering resolve. The changelog
  then links the commit to `/roadmap#p1-03`, and that task grows a "Latest" line pointing
  back. The list of ids is in `data/roadmap.json` (or the roadmap sheet).
- Run `npm run hooks:install` once per clone to enable the tracked hooks in `.githooks`.
  Every `git commit` then refreshes `frontend/lib/changelog*.generated.ts` and records it as
  a follow-up `chore(changelog): refresh snapshot` commit; push both commits as usual. If
  the GitHub API or git history is unavailable the hook warns and leaves the snapshot
  untouched, so run `cd frontend && npm run changelog` before pushing. The pre-push hook
  is a safety net for merge/rebase commits: if it refreshes the snapshot it commits it and
  stops once so you can push again.
- When a week's work is worth announcing, `node scripts/reddit_digest.mjs` drafts the
  r/TheoCompass post from those same entries — `--open` copies the body and opens the submit
  form, `--mark-posted <url>` records it. It never posts by itself; the selection rules and the
  two slots you have to write yourself are in `docs/DEVELOPER_GUIDE.md` §15.

**Undo**
- `git reset --hard HEAD` — discard everything since the last commit.
- `git checkout -- <file>` — revert a single file.
- `git revert <sha>` — undo an already-pushed commit.
- `git reflog` — recover "lost" commits.

**Never committed (regenerable — see `.gitignore`)**
- `precomputed/` — rebuilt by `node scripts/build_precomputed.js` (Step 2).
- `theocompass-api/seed.sql` — rebuilt by `python scripts/generate_sql_seed.py` (Step 3).
- `theocompass-api/roadmap_seed.sql` — rebuilt by `python scripts/generate_roadmap_seed.py` (Step 5).
- `node_modules/`, `.next/`, `.wrangler/`, `.env*`, `.dev.vars*` — local only.

---

## Frontend Deployment (Cloudflare Pages)

The frontend deploys to Cloudflare Pages with the `@cloudflare/next-on-pages` adapter.

**Cloudflare Pages project settings (already configured in the dashboard):**
- **Root directory:** `frontend`
- **Build command:** `node ../scripts/build_changelog.mjs && NEXT_PUBLIC_API_URL=https://theocompass-api.theocompass-project.workers.dev npx @cloudflare/next-on-pages@1`
- **Build output directory:** `.vercel/output/static`

**Why the changelog step is chained into the build command:** `/changelog` renders
`frontend/lib/changelog.generated.ts`, a snapshot of the Git history written by
`scripts/build_changelog.mjs`. `@cloudflare/next-on-pages@1` invokes `next build` directly, so a
`prebuild` npm script would never run here — the generator has to be part of the build command
itself. Without it the page still builds, from the last committed snapshot; it just does not
include the push that triggered the build. The generator reads `git log` for the commit being
built and the public GitHub API for the older history, and it fails soft (no network, a rate
limit, no `git` → a warning and the previous snapshot), so it can never break a deploy.
Locally the check is chained into the build: `npm run build` in `frontend/` runs
`changelog:check` first and fails if the committed snapshot is stale, so the local build
catches what the deploy (which regenerates) would hide. `npm run changelog` refreshes the
snapshot and `npm run changelog:check` is the same gate on its own.

**Why `frontend/.npmrc` exists:** `npx @cloudflare/next-on-pages@1` re-resolves dependencies on every build and pulls the latest `wrangler`, which now requires `@cloudflare/workers-types@^5`, while `next-on-pages` requires `^4`. That mismatch aborts the build with `ERESOLVE`. `frontend/.npmrc` sets `legacy-peer-deps=true` so the build proceeds.

> `@cloudflare/next-on-pages` is deprecated. When you're ready to modernize, either migrate to the OpenNext adapter (`@opennextjs/cloudflare`) or — since this app is fully static — switch to a plain `output: "export"` static deploy (build command `npm run build`, output directory `out`).

No frontend redeploy is needed when only the D1/KV data changes — only when the `frontend/` code changes.

---

## Dev Tools & Shortcuts 

During development or testing, you might want to skip the 30-120 question quiz and generate results immediately. The developer tool modal is available in development and on the live site. 

**How to Unlock Dev Mode:** 
1. Navigate to the Quiz page (`/christian-denominations`). 
2. Click the **"Restart"** button located in the top-right header. 
3. In the confirmation modal, open **Access code** and type the site's developer code. 
4. Click **Open developer tools** to open a menu where you can instantly generate random answers, or dynamically pull a specific denomination's perfect answers (e.g., `DENOM_032`) directly from the D1 database to test the 100% match accuracy.

**Choosing the access code:** on a deployment, the `GET /api/dev/profile` endpoint that pulls a denomination's answers requires the code to match the Worker's `DEV_TOOLS_CODE` secret (`npx wrangler secret put DEV_TOOLS_CODE` from `theocompass-api`). Any non-empty code opens the modal, but only the matching code gets data; a Worker with no secret answers 404. Local `wrangler dev` accepts any non-empty code and needs no secret.

*Note: This feature is intended for testing purposes only. Generated results are marked as dev runs and are excluded from completion statistics.*

---

## Troubleshooting

**"Cannot find module 'csv-parse'" when running Node script?**
Run `npm install csv-parse` in the root folder.

**"table questions has no column named X: SQLITE_ERROR"**
This happens if you altered the database schema but your local database still has the old table. Ensure your Python script includes `DROP TABLE IF EXISTS` commands before the `CREATE TABLE` commands.

**The site says "TheoCompass is paused for today" (HTTP 503 with `D1_LIMIT_REACHED`)?**
The Workers Free plan's daily D1 row allowance is used up. Nothing is broken and no data was lost: the API answers 503 until 00:00 UTC, and the message shows the exact reset time in your own timezone. Reads (questions, results, roadmap) stop first; a failed quiz-completion stat or issue report is the same allowance running out on the write side. Either wait for the reset or upgrade the D1 plan.

**Worker throwing 0xc0000005 access violations locally?**
This is a known Windows bug with Cloudflare Wrangler. Bypass local testing by deploying to a dev environment: `npx wrangler deploy` and testing the live `.workers.dev` URL.
