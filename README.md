# TheoCompass Data Architecture & Workflow 

Welcome to the data management hub for TheoCompass. This architecture is powered by a hybrid **Cloudflare D1 Relational Database** and **Cloudflare KV Cache**, ensuring massive multi-dimensional theological calculations run instantly at the edge.

**👋 Are you a developer contributing to the project?**
Start by reading our [Developer Architecture Guide](./docs/DEVELOPER_GUIDE.md) to understand the tech stack, data flow, and current state of the backend. Then, read the [Methodology Guide](./docs/METHODOLOGY_GUIDE.md) to understand the 14-axis scoring algorithm that powers the quiz results. For a high-level summary of the whole quiz (developer view + quiz-taker view), see the [Quiz Overview](./docs/QUIZ_OVERVIEW.md).

This document outlines the streamlined workflow that pushes theological data updates from the raw master exports in `/data` to the live production database, plus the local DeepSeek Harness plugins that validate and draft that data.

---

## The 4-Step Update Workflow

Whenever you make theological tweaks, correct typos, or add new denominations to the master exports, follow this workflow to push those changes live. Run the validator plugin (see [Developer Plugins](#developer-plugins-deepseek-harness)) after Step 1 and before Step 2; it catches the export defects that would otherwise surface as a bad seed.

### Step 1: Update the Master Exports (Source of Truth)
Edit your master Google Sheets and export/overwrite the files in the `/data` folder. Keep the format each export already uses: the denominations matrix is tab-separated (`.tsv`) because its answer texts contain commas.

**Required Files:**
- `TheoCompass (v2.0) - QUESTION_MASTER.csv`
- `TheoCompass (v2.0) - Hidden Dimensions.csv`
- `TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv`
- `TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv`
- `TheoCompass (v2.0) - QUIZ_SEQUENCE.csv`
- `TheoCompass (v2.0) - FAMILIES.csv`

**Edits made in the admin tool have to come back to `/data` first.** The admin editors at `/admin/questions` and `/admin/denominations` save straight to D1, not to the master exports, so a re-seed from stale files silently reverts those edits. Three bridges export the D1 state back into the exports; each keeps the previous header as the column-order authority, refuses to write a row the shared rules reject, prints the drift before writing, and leaves an unchanged export byte-identical to the committed file:

```bash
npm run scoring:export        # python3 scripts/export_scoring_csv.py
npm run questions:export      # python3 scripts/export_questions_csv.py
npm run denominations:export  # python3 scripts/export_denominations_csv.py

npm run data:export-all       # the three above, in this order
```

`data:export-all` forwards its arguments to every step, so `npm run data:export-all -- --local --dry-run` runs the whole bridge against the local D1 that `wrangler dev` seeds and writes nothing. Each script takes the two flags on its own too; without `--local` they read the remote database.

The Python steps need pandas from `requirements.txt`: `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt`, then activate that venv (or call `.venv/bin/python3` directly) before any `npm run data:*` / `check:*` command. A bare `python3` without pandas fails `npm run data:check` before it tests anything.

| Export | Rewritten from D1 | Kept from the master file, because D1 has no column for it |
| --- | --- | --- |
| Scoring | `answer_scoring`'s 12 axes per answer and `hidden_dimensions`; an N/A axis stays `N/A` | — |
| Questions | `questions`: id, category code, priority score, full text; Hidden Dimensions from `hidden_dimensions` joined to `questions` | `Differentiation_Power`, `User_Familiarity`, `Theological_Importance`, `Category_Priority_Rank`, `Logical_Order_Deep` (blank for a new question) |
| Denominations | the ten record columns, the answer cell rebuilt from the selected answer option ids, certainty and tolerance | `Founded_Century`, `Major_Proponents`, the sheet's spelling of `Est_Members_Global` (e.g. `~1.3 Billion`), and the certainty/tolerance of a question whose answer is empty (the seeder writes no row there) |
| FAMILIES | family name, founded century, region, members and description | `Family_ID`; a newly added family gets a derived `F###` and a printed note |

Several answer options in one cell are joined with a pipe (the separator `generate_sql_seed.py` splits on). A cell whose selection has not changed keeps the sheet's own spelling — that is why an untouched export round-trips byte for byte — and a run that does change something prints the drift first, for example:

```
denominations: 230 rows, 107 columns, 32 question triplets
  drift: 0 added; 0 removed; 1 changed; first change DENOM_032: GOD_01_Answer …
```

`QUIZ_SEQUENCE.csv` is not exported: its `Include_Quick` / `Include_Standard` / `Include_Deep` and `Display_Order_Quick/Standard/Deep` columns are still edited by hand (D1 stores copies, but no bridge writes them back yet), as are the handwritten question columns above.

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
Finally, you execute the generated SQL file against your Cloudflare D1 database and upload the JSON profiles to the KV Cache.

**For Local Testing:**
```bash
cd theocompass-api
npx wrangler d1 execute theocompass-db --local --file=./seed.sql
npm run kv:update-local
```

**For Production (Live Website):**
```bash
cd theocompass-api
npx wrangler d1 execute theocompass-db --remote --file=./seed.sql
npm run kv:update-remote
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
- After a push, `cd frontend && npm run changelog` in the same commit that changes behaviour.
  The page rebuilds from `git log` on Pages regardless, but committing the refreshed
  `lib/changelog*.generated.ts` keeps the snapshot reviewable in the diff.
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

During development or testing, you might want to skip the 30-120 question quiz and generate results immediately. The developer tool modal is hidden in the UI to keep it clean for users. 

**How to Unlock Dev Mode:** 
1. Navigate to the Quiz page (`/christian-denominations`). 
2. Click the **"Restart"** button located in the top-right header. 
3. In the confirmation modal, type the secret code: **`mod`**. 
4. A **"🚀 Unlock Dev Tools"** button will appear. 
5. Click it to open a menu where you can instantly generate random answers, or dynamically pull a specific denomination's perfect answers (e.g., `DENOM_032`) directly from the D1 database to test the 100% match accuracy.

*Note: This feature is intended for testing purposes only. The `GET /api/dev/profile` endpoint it calls answers only on a local host (`wrangler dev`); on a deployment it returns 404, so the modal degrades to an error card rather than exposing data.*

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
