# Frontend architecture audit — 2026-12-14

Read-only audit of the Next.js frontend (`frontend/`) for consistency and structure, run on 2026-12-14.
Measured against the working tree at `main` `bd28506` (dirty only by two untracked `data/i18n/.~lock.*` files), not a clean checkout.
No source file was changed by this audit; the only tracked change is this report.
No CI or git hook runs anything for this frontend, so every check below is one a person must run.
Three independent slices (boundaries/data flow, component architecture, design system/i18n/a11y) were produced read-only; their claims were merged, de-duplicated and spot-checked against the source. One claim was corrected (A8). The raw slices and the build log are kept in the ignored `output/frontend-audit/` folder.

## Baseline measured at audit time

| Check | Command | Result |
|---|---|---|
| Type check | `cd frontend && npx tsc --noEmit` | exit 0 |
| Production build | `cd frontend && npm run build` | exit 0 — changelog snapshot current (248 commits, 204 entries, 8/8 node tests), `design tokens: 0 pinned occurrences, no regressions`, Next 16.1.6 webpack, all app routes `ƒ` dynamic, `/sitemap.xml` static. Warnings: `middleware` file convention deprecated (use `proxy`), Node `module.register` DEP0205, edge runtime disables static generation |
| Lint | `cd frontend && npm run lint` | **exit 1 — 39,958 problems (335 errors, 39,623 warnings)**. Almost all come from generated `.vercel/output/**` and `.wrangler/**` which the flat config does not ignore. Source-only (excluding `.next/.vercel/.wrangler/node_modules/out/build`): **131 files, 64 errors + 8 warnings** — 57 `no-explicit-any`, 6 `react-hooks/set-state-in-effect`, 4 `exhaustive-deps`, 3 `no-unused-vars`, 1 `react-hooks/refs`, 1 `next-script-for-ga` |
| Design ratchet | `cd frontend && npm run check:tokens` | exit 0 — `design tokens: 0 pinned occurrences, no regressions` |
| Frontend tests | `frontend/package.json` scripts | **none** — no `test` script, 0 `*.test.*` / `*.spec.*` files under `frontend/` |
| CI | repo root | **none** — no `.github/` workflows, no git hooks |
| API suite | not re-run (out of scope) | baseline from the 2026-12-12 audit — vitest worker tests only; they cover the worker, not the UI |

## Ranked findings

**2 high / 13 medium / 8 low — 23 findings**

| # | Sev | Axis | Area |
|---|---|---|---|
| A1 | high | component architecture | `_QuizController.tsx` is a 1,979-line monolith |
| A2 | high | tooling | no frontend tests, no CI, lint drowned by generated output |
| A3 | med | boundaries | `lib/api` imports from an app route folder; 5 API-base reads, 2 fallback policies |
| A4 | med | boundaries | five hand-written request helpers with drifting error/auth contracts |
| A5 | med | types | the quiz result path is `any` end to end |
| A6 | med | data flow | same coordinate/family data fetched 3 ways; stale deps; no aborts |
| A7 | med | auth surface | admin/mod gate code duplicated across 7 surfaces; some persist code before verifying |
| A8 | med | dev surface | dev fill tools ship in the prod bundle, unlocked by typing `mod` (corrected) |
| A9 | med | resilience | quiz progress restored unvalidated; no error boundary |
| A10 | med | i18n | `/zh-Hans` declares Chinese over an English page; 648 of 811 catalog keys unused |
| A11 | med | i18n routing | locale-unaware `next/link` and `canonical: "/"` on localized routes |
| A12 | med | accessibility | modal focus trap escapes; background never inert |
| A13 | med | accessibility | compass chart marks and legend filter are mouse-only |
| A14 | med | privacy | GA4 loads before any consent decision |
| A15 | med | i18n | metadata, dates and numbers pinned to English |
| A16 | low | tooling | i18n catalog checks exist but are unwired |
| A17 | low | consistency | two CSV paste parsers, duplicated formatter, duplicated scoring matrix |
| A18 | low | housekeeping | dead component and unused exports |
| A19 | low | accessibility | tab roles on links, no arrow-key radio group, no `aria-invalid`, reduced motion |
| A20 | low | design system | off-theme hexes and repeated untokenised recipes outside the ratchet |
| A21 | low | data ownership | taxonomy labels/colours hardcoded, mirror D1-owned families |
| A22 | low | payload | full 48 KB English catalog serialized into every page |
| A23 | low (UNVERIFIED) | deploy | README deploy command may run `next build` without `--webpack` |

## What is already consistent (checked, no finding)

- One `cx` implementation (`_cx.ts`, re-exported from `_Button`), one `Dialog` + `useModalA11y`, one `useUnsavedChanges`, shared `AdminPager`/`SortHeader`/`TableFilters`/`FilterBar`. `AdminGate` lives in the denominations folder but is genuinely one component, imported by questions too.
- The generated changelog boundary is sound: `lib/changelog.generated.ts` header, `scripts/build_changelog.mjs --check` wired into `build`, 8 node tests pass, `lib/changelog.ts` is the read accessor. Only `CHANGELOG_SUMMARY` is unused.
- `npm run check:tokens` is wired into `build` and green. Literal z-index classes all sit on the 0/10/20/30/40/50 ladder; no inline `borderRadius`. The ratchet's known blind spot (`className={expr}` escaping three combination rules) currently hides 0 violations per an AST probe.
- No secrets or server-only code in the client graph. The only `process.env` reads are `NEXT_PUBLIC_API_URL` and `NODE_ENV`. `shared/rules` is pure ESM imported for validation, not re-implemented. Frontend label lists are display copy, not duplicated rules.
- No `@ts-ignore` / `@ts-expect-error`; one `eslint-disable` (`FingerprintPanel.tsx:527`); 0 raw `<img>` (5 `next/image`). Skip link, focus ring, single live `h1`, `aria-live` regions present. `app/[locale]/layout.tsx` validates the locale and uses `next-intl`'s server config correctly for Next 16 async `params`.
- Deliberate, documented exceptions: `images.unoptimized`, accept-only cookie banner, zh-Hans as a preview locale (noindex, absent from sitemap).

## Findings

### A1 — high — the quiz state machine is one 1,979-line component

- **What** — `_QuizController.tsx` holds the entire quiz flow: mode select, instructions, quiz, results, modals and the results payload. 53 `useState` declarations, 7 effects, 3 memos, 0 `useReducer`, 0 `useCallback`. Four full-page `return`s and the same modal host re-inserted at four points.
- **Where** — `frontend/app/[locale]/christian-denominations/_QuizController.tsx`: state `:145-285`, returns `:1341`, `:1381`, `:1777`, `:1909`, modals `:1361`, `:1627`, `:1843`, `:1921`.
- **Evidence** — `wc -l` = 1979; 53 `useState` declarations; `useReducer(` 0, `useCallback(` 0. Other quiz views have already been extracted into `_components/` — this is the last monolith.
- **Consequence** — every step shares one state block and one render tree, so a change to one step can affect all four. A6 (stale effect deps) and A9 (unguarded persistence) are symptoms.
- **Fix shape** — `useReducer` with typed transitions for the quiz flow; a `useQuizPersistence(answers, setAnswers)` hook; small view components (`InstructionsView`, `QuestionView`, `ResultsView`); one modal host at the end of the tree instead of four.
- **Effort** — L.

### A2 — high — the frontend has no working feedback loop: no tests, no CI, and lint is unusable

- **What** — `frontend/package.json` has no test script and there are no frontend test files; the repository has no CI workflow or hook. `npm run lint` fails with 39,958 problems, of which 39,623 are warnings from generated `.vercel/output/**` and `.wrangler/**` (flat-config `globalIgnores` only lists `.next`, `out`, `build`, `next-env.d.ts`). The source itself has 64 errors and 8 warnings.
- **Where** — `frontend/eslint.config.mjs:9-16`; `frontend/package.json:5-20`; `.gitignore:46` (`output/` ignored).
- **Evidence** — source-only lint breakdown: 57 `no-explicit-any`, 6 `react-hooks/set-state-in-effect`, 4 `react-hooks/exhaustive-deps` (warn), 3 `no-unused-vars` (warn), 1 `react-hooks/refs`, 1 `next-script-for-ga` (warn). Build, type check, token ratchet and changelog gates all pass today, so the only red gate is the one nobody can read.
- **Consequence** — a real error is indistinguishable from 39k generated-file warnings; every other finding here survives because nothing would go red.
- **Fix shape** — add `.vercel/**`, `.wrangler/**`, `output/**` to `globalIgnores`; fix the 64 source errors; add a minimal test runner (node:test or vitest) for pure modules (CSV parsers, formatters, error mapping, persistence validation); wire lint + tsc + tests + token + changelog checks into one CI job.
- **Effort** — S for the ignore fix, M for tests and CI.

### A3 — medium — the API boundary runs backwards: `lib/api` imports from an app route folder, and the base URL is read five ways with two policies

- **What** — `lib/api.ts` imports `getApiUrl` from `app/[locale]/christian-denominations/_helpers.ts` (a 494-line UI helper module) and its types from the feature's `_types`. Components also bypass the API module with raw `fetch` and read `process.env.NEXT_PUBLIC_API_URL` inline: some with `!` (missing env → `undefined/api/...`), some with `|| "http://localhost:8787"`, one with `??`. The public `denominations/_api.ts` says its readers "read on the server, never in the browser", but is imported by a `'use client'` component; there is no `server-only` package or guard.
- **Where** — `frontend/lib/api.ts:9`; `frontend/app/[locale]/christian-denominations/_helpers.ts:5-7`; inline reads `CompassChart.tsx:81-82`, `:240-241`; `_QuizController.tsx:297-298`, `:985-988`, `:1022-1030`; `app/[locale]/denominations/_api.ts:94-101`; `app/[locale]/_components/_TraditionsPreview.tsx:6`.
- **Consequence** — the `lib` layer cannot be reused or tested without the app route tree; five inline fetches bypass the shared error classification; a missing env var produces two different failure modes.
- **Fix shape** — one `lib/api-base.ts` exporting `getApiUrl()` with a single policy (fail loudly, never `localhost` fallback in a browser); move the feature types to `lib/` (or a `features/quiz/` folder) so `lib/api.ts` depends only on `lib`; add `server-only` where intended; replace inline `fetch` with API functions.
- **Effort** — M.

### A4 — medium — five hand-written request helpers with drifting error and auth contracts

- **What** — request handling is re-written in `lib/api.ts` (`errorFrom`), `admin/questions/_api.ts:153-177` (`request<T>`), `admin/denominations/_api.ts:124-148` (`request<T>`, plus a bypass at `:299-334`), `admin/_source-refs.ts:45-68`, `denominations/_api.ts:103-109`. Only the last sets `AbortSignal.timeout(10_000)`. `CODE_REFUSED` is declared in `lib/api.ts:556`, `admin/questions/_api.ts:10`, `admin/denominations/_api.ts:9` and inline at `lib/api.ts:178`, and matched by substring in `_RoadmapExplorer.tsx:208` (`message.includes("no longer accepted")`). `unlockRoadmap` (`lib/api.ts:153`) returns `false` on 401 while `updateRoadmapTask` (`:174`) throws.
- **Consequence** — almost every request can hang forever; the same 401 produces a different UI in every screen; a message rewording silently breaks the roadmap lock.
- **Fix shape** — one `request<T>(path, init, {timeoutMs})` with a typed error (`ApiError | CodeRefusedError`); replace literal string checks with a discriminated code; delete the copies.
- **Effort** — M.

### A5 — medium — the quiz result path is `any` from the network response to the cards

- **What** — ESLint reports 57 `@typescript-eslint/no-explicit-any` errors in 12 source files; the densest are in the quiz path: `CompassChart.tsx` 27, `_helpers.ts` 10, `_ResultsDashboard.tsx` 7, `lib/gtag.ts` 5, `_QuizController.tsx` 4, `_ExportCard.tsx` 4. `DenominationMatch` / `FamilyMatch` / `CalculateResponse` exist in `_types.ts:41,54,74`, but the result state and component props stay `any`, and `lib/api.ts:52-69` does `(await res.json()) as CalculateResponse`.
- **Consequence** — the most-edited code path gets no type checking; a renamed server field becomes an `undefined` at render time with no compile error.
- **Fix shape** — type the chain fetch → state → props; parse the response once (small guard) instead of an unchecked cast; replace `any` in the chart data and export props.
- **Effort** — M.

### A6 — medium — the same coordinate/family data is fetched three times per result, with stale dependency lists and no cancellation

- **What** — the controller fetches `/api/coordinates` in an effect keyed on `[currentView, results.length]` whose closure reads `results`; `_ResultsDashboard` fetches families in a `useMemo`; `CompassChart` fetches `/api/families` (despite already receiving `families` as a prop) and `/api/coordinates?mode=quick` in two effects with `[]` deps; the hidden export card is always mounted so the hidden chart fetches too; none aborts. On the home page `_LiveStats` and `_HeroStats` both call `loadQuizStats` → duplicate `/api/stats`; `_RoadmapMilestones` and `_TraditionsPreview` fetch after mount instead of receiving server data.
- **Where** — `_QuizController.tsx:292-357`; `_ResultsDashboard.tsx:183-195`, `:473`; `CompassChart.tsx:76-103`, `:237-261`; `_QuizController.tsx:1802` → `_ExportCard.tsx:180`; `_LiveStats.tsx:55`; `_HeroStats.tsx:56`; `_RoadmapMilestones`; `_TraditionsPreview.tsx:6`.
- **Consequence** — redundant requests on every result view and every home visit; stale closures; navigating away mid-request lets the response land on an unmounted tree.
- **Fix shape** — load coordinates/families once (server component or one hook at the route boundary) and pass them down; pass `families` into `CompassChart`; `AbortController` cleanup in each effect; fix the dependency lists.
- **Effort** — M.

### A7 — medium — admin/mod gate code is copy-pasted across seven surfaces and some screens persist the code before verifying it

- **What** — seven components repeat read-code → load → `CODE_REFUSED` → forget → unlock → lock: `_DenominationList.tsx:198-239`, `_QuestionList.tsx:286-330`, `_DenominationEditorPage.tsx:64-82`, `_QuestionCreatePage.tsx:46-66`, `_DenominationMatrixPage.tsx:108-214`, `_AdminLanding.tsx:101-166`, `_RoadmapExplorer.tsx:178-191`. 14 components import `lib/mod-code`. There are three different gate UIs: `_AdminGate`, `_AdminLanding.tsx:98-164`, `_FeedbackQueue.tsx:443-498`. Unlock flows in `_DenominationList.tsx:230-234`, `_QuestionList.tsx:293-298`, `_DenominationEditorPage.tsx:51-82`, `_QuestionCreatePage.tsx:56-60` write the code to `sessionStorage` *before* verifying it, whereas `_FeedbackQueue.tsx:464-489` and `_AdminLanding.tsx:150` verify first. `middleware.ts` does i18n only; admin pages are public server shells. The worker checks `ADMIN_CODE` on API calls, so the real protection is server-side — the client gate is a UI convention.
- **Consequence** — inconsistent lock/unlock UX; a wrong code lingers in `sessionStorage` until a 401 arrives; adding a screen means copying ~40 lines.
- **Fix shape** — one `useAdminGate()` hook (verify then store; clear on 401) and one gate component; screens render through it.
- **Effort** — M.

### A8 — medium — developer fill tools ship in the production bundle, unlocked by typing `mod` in the restart dialog

- **What** — `_Modals.tsx:361` renders the dev-tools section when `devCode === "mod"`, with no env gate; it calls `onUnlockDevTools` → `_QuizController.tsx:1317`. The dev modal offers random answers, a fixed "Perfect Catholic" fill, and a denomination-profile fill. `handleDevAutoFill` (`_QuizController.tsx:952`) marks `completionSourceRef.current = "dev"` (client-side only) and POSTs `/api/calculate`. The only thing keeping such results out of statistics is `const countsAsStatistic = completionSourceRef.current !== "dev"` at `:856`.
- **Corrected claim** — `/api/dev/profile` is **not** public: `theocompass-api/src/index.ts:297-305` returns 404 unless `isLocalRequest(request)`, and `theocompass-api/src/roadmap.ts:76-83` accepts only `localhost`/`127.0.0.1`/`[::1]`. So no answer key leaks. What remains true: random fills and the fixed fill work entirely client-side in production, so a visitor can generate synthetic results and hit `/api/calculate`, and moderator tooling is visible in the production UI.
- **Fix shape** — gate dev tools on `process.env.NODE_ENV !== "production"` or a server flag; keep the worker's local-only guard; do not rely on a client ref for stats exclusion.
- **Effort** — S.

### A9 — medium — saved quiz progress is restored without validation and the quiz route has no error boundary

- **What** — the load effect `JSON.parse`s `theocompass_quiz_progress` and calls `setUserAnswers(data.userAnswers)` after checking only `data.questions.length > 0`. The save effect then runs `Object.keys(userAnswers).length` and `restoreQuestionState(userAnswers[currentQuestion.id])`, so a stale payload without `userAnswers` throws in an effect. `localStorage.setItem` is unguarded (quota / private mode). `userAnswers` is also read from `localStorage` during render (`:1342`) without a guard. There is no `app/[locale]/error.tsx` or `global-error.tsx`.
- **Where** — `frontend/app/[locale]/christian-denominations/_QuizController.tsx:386-396`, `:407-416`, `:1342`.
- **Consequence** — an old shape in `localStorage` can white-screen the quiz route with no recovery UI.
- **Fix shape** — validate the payload (small schema or guards + defaults), try/catch the write, add a route error boundary.
- **Effort** — S.

### A10 — medium — `/zh-Hans` declares `lang="zh-Hans"` but renders English; most of the catalog is unused

- **What** — `messages/en.json` has 811 leaf keys in 26 namespaces (48,426 bytes); `messages/zh-Hans.json` is `{}`. Only 13 of 96 TSX files import `next-intl` (5 of 26 namespaces wired, 163/811 leaves used). `layout.tsx` sets `<html lang={locale}>` → `/zh-Hans/*` serves English body copy under a Chinese `lang`. The locale is `preview` (noindex, not in sitemap, no switcher), so it is reachable only by direct URL, and `docs/I18N.md` describes this as a deliberate pilot.
- **Where** — `frontend/messages/en.json`, `frontend/messages/zh-Hans.json`, `frontend/i18n/locales.ts:27`, `frontend/app/[locale]/layout.tsx:80`.
- **Consequence** — shared preview links mislabel the language and screen readers pick the wrong voice; 648 dead keys are maintenance weight and drift.
- **Fix shape** — either keep the preview route out of the build until namespaces are wired, or set `lang` to the language actually rendered; trim or annotate unused keys; add the check from A16.
- **Effort** — M.

### A11 — medium — locale-unaware links and a `canonical: "/"` on every localized home

- **What** — 17 files import `next/link`; only 5 use `i18n/navigation`. `_Button.tsx:1` uses `next/link` so `ButtonLink` loses the locale; `_QuizEntryButton.tsx:49` hard-codes `href="/christian-denominations"`; `_SiteFooter.tsx:3,50,55,62`; `app/[locale]/page.tsx:57` sets `alternates.canonical: "/"` for every locale.
- **Consequence** — navigating from `/zh-Hans/*` jumps back to the English URLs; all localized homes canonicalise to the English root.
- **Fix shape** — import `Link` from `i18n/navigation` (or wrap it once) everywhere; build `alternates`/`canonical` from the current locale in `generateMetadata`.
- **Effort** — S–M.

### A12 — medium — the modal focus trap can be escaped and the background is never inert

- **What** — `useModalA11y` only wraps `Tab` at the first/last element (`document.activeElement === first | last`). The dialog panel has `tabIndex={-1}` (`_Dialog.tsx:83`), so clicking the dialog body leaves focus on the panel — an element that is neither first nor last — and `Shift+Tab` escapes. No modal sets `inert`/`aria-hidden` on the background (`inert` only appears in `_LiveStats.tsx:172` and `_ExportFrame.tsx:56`).
- **Where** — `frontend/app/[locale]/_components/_useModalA11y.ts:92-105`; `_Dialog.tsx:83`.
- **Fix shape** — on `keydown`, if the active element is not in the focus list, jump to first (Tab) / last (Shift+Tab); set `inert` on the app root while a dialog is open.
- **Effort** — S.

### A13 — medium — the compass chart's marks and legend filter are mouse-only

- **What** — `CompassChart.tsx:127` renders dots as `<g style={{ cursor: 'pointer' }}>` with no `role`/`tabIndex`/key handler; `Scatter` `onClick` at `:562-571` is the only way to select; the legend `<span onClick className="…cursor-pointer">` at `:708-714` is not focusable. The span satisfies the token ratchet's `cursor-pointer` convention while remaining keyboard-inaccessible.
- **Fix shape** — render legend filters as real `<button>`s; give marks `tabIndex={0}`, `role="button"`, Enter/Space handlers, or offer a keyboard-accessible table of the same data.
- **Effort** — M.

### A14 — medium — GA4 loads before any consent decision

- **What** — `layout.tsx:86-95` injects the gtag script and config unconditionally in the server-rendered `<head>`; `ClientLayout.tsx:39` renders an accept-only cookie button whose consent cookie is client-side only and cannot gate a script already emitted by the server. The file's own comment acknowledges this.
- **Where** — `frontend/app/[locale]/layout.tsx:86-95`; `frontend/app/[locale]/ClientLayout.tsx:39`.
- **Consequence** — analytics runs for every visitor regardless of choice; a privacy-notice gap independent of the architecture.
- **Fix shape** — load gtag after consent (e.g. `next/script` + consent check) or remove the banner and state the policy plainly.
- **Effort** — S.

### A15 — medium — metadata, dates and numbers stay English on localized routes

- **What** — `lib/site.ts:18-20` `SITE_TITLE`/`siteDescription`; `MONTHS` tables `:76,:103,:120`; `changelog/page.tsx:35` hard-codes `"Changelog | TheoCompass"`; admin page titles are hard-coded; `toLocaleDateString("en-US")` at `_QuizController.tsx:1814`, `_ExportLabelsCard.tsx:77`, `_ExportFingerprintCard.tsx:156`; `"en-GB"` at `_LiveStats.tsx:38`; `"en"` at `_TraditionsPreview.tsx:80`, `_FeedbackQueue.tsx:143`; `lib/roadmap.ts:201`; `lib/quiz-stats.ts:79`. `useLocale()` is used nowhere.
- **Fix shape** — pass the locale into formatters (`Intl.DateTimeFormat(locale)`), use `getTranslations` inside `generateMetadata`.
- **Effort** — M.

### A16 — low — i18n catalog checks exist but are not wired

- **What** — `scripts/test_i18n_catalog.py` (190 lines) is referenced only in `docs/I18N.md:89`; nothing in `package.json` or CI runs it. There is no key-parity, unused-key, duplicate-JSON-key or `mergeMessages` check. `en.json` has no duplicates or empty strings today; `mergeMessages(en, {})` returns `en`.
- **Fix shape** — add `npm run i18n:check` and call it from the same CI job as A2.
- **Effort** — S.

### A17 — low — two CSV paste parsers with different quote rules, a duplicated formatter, and a duplicated scoring table

- **What** — `_ScoringMatrix.tsx:163-189` `splitDelimited` (a quote opens a field wherever it appears) versus `_DenominationMatrix.tsx:83-109` `splitFields` (quote only when the field is empty); `_ScoringMatrix.tsx` has `ScoringMatrix:556` and `HiddenScoringMatrix:970` duplicating paste+save; members formatter duplicated in `_helpers.ts:439-445` (`formatMembers`) and `_TraditionsPreview.tsx:19-25` (`membersLabel`).
- **Fix shape** — one parser with tests, one formatter, factor the hidden table out of the duplicated save path.
- **Effort** — S.

### A18 — low — dead component and unused exports

- **What** — `app/[locale]/_components/_RankCurve.tsx` (290 lines) has no importer and is still named in `DEVELOPER_GUIDE.md:857` at an old path. Unused: `lib/api.ts:78` `fetchCoordinates` (shadowed by a local `fetchCoordinates` at `_QuizController.tsx:295`), `lib/api.ts:96` `fetchMeta`, `:105` `fetchDevProfile`, `admin/_source-refs.ts:96` `updateSourceRef`, `admin/questions/_api.ts:254` `saveOptionScoring`, `lib/gtag.ts:7` `trackPageView`, `_helpers.ts:289,299,312` `getGapLegend`/`getDistinctiveAxes`/`getTraitTags`, `CHANGELOG_SUMMARY`.
- **Fix shape** — delete after a final grep; drop the doc reference.
- **Effort** — S.

### A19 — low — smaller accessibility and semantics issues

- **Tabs as links** — `_DenominationTabs.tsx:6,10-16,24-47` puts `role="tab"`/`role="tablist"`/`aria-selected` on `next/link` anchors with no `tabpanel`, roving focus or arrow keys; the public `_SegmentedTabs.tsx:54-75` implements tabs correctly.
- **Radio group without arrow model** — `_ReportIssue.tsx:302-313` has `role="radiogroup"`/`role="radio"` and no key handling (the star rating at `_PostQuizFeedback.tsx:1034-1072` does it right).
- **Validation announcements** — 69 `input`/`select`/`textarea`, 0 `aria-invalid`, no `aria-describedby`; `role="alert"` is used 21 times for errors.
- **Reduced motion** — `_SegmentedTabs.tsx:41` uses `scrollIntoView({ behavior: 'smooth' })` and `_QuizController.tsx:918` uses `window.scrollTo({ behavior: 'smooth' })`; `_helpers.ts:59-64` already has `prefersReducedMotion`, unused there.
- **SVG labels** — several inline SVGs lack `aria-hidden`/labels (minor).
- **Fix shape** — one accessibility pass; wire the existing preference helper.
- **Effort** — S.

### A20 — low — off-theme hexes and repeated untokenised recipes slip past the ratchet

- **What** — off-theme hexes: `_helpers.ts:271-285` six gap colours, four absent from `@theme` (`#8a5a00`, `#a30f1b`, `#7a0a14`, plus `page.tsx:101` `#14273f`); `CompassChart.tsx` stroke/fill literals; `lib/palette.ts` holds 49 hexes claiming to mirror "app/globals.css" (stale path) with no parity check. Repeated recipes outside the token set: `rounded-card border border-punch-500/40 bg-punch-50` ×11 in 6 files (`_PostQuizFeedback.tsx:1011`, `_ResultsDashboard.tsx:327`, `_RoadmapExplorer.tsx:270,294`, `_RoadmapActions.tsx:34`, `_FeedbackQueue.tsx:206,606`); `underline decoration-rule-strong underline-offset-2` ×14; `rounded-card border border-rule bg-paper-raised` ×7; `py-[0.05rem]` ×4; magic spacing `mt-[14px]` / `mt-[0.45rem]` / `h-[2px]`.
- **Fix shape** — promote gap/scale colours and the three repeated recipes into tokens or component classes; fix the palette comment and add a parity check (or derive from CSS variables).
- **Effort** — S–M.

### A21 — low — taxonomy labels and colours hardcoded in the frontend

- **What** — `lib/taxonomy.ts` hardcodes `FAMILY_GROUPS` / `FAMILY_COLORS` that mirror the D1-owned `denomination_families` rows; nothing checks they match.
- **Where** — `frontend/lib/taxonomy.ts`.
- **Fix shape** — fetch the family list and use the DB names/colours, or generate the module during seed and check it in build.
- **Effort** — S.

### A22 — low — the full English catalog is serialized into every page

- **What** — `app/[locale]/layout.tsx` renders `<NextIntlClientProvider>` with no narrowing, so the whole ~48 KB `en.json` is embedded in every page's RSC payload, including pages with no client translation use.
- **Fix shape** — pass only the namespaces client components need, or move translations to server components.
- **Effort** — S.

### A23 — low (UNVERIFIED) — README deploy command may run `next build` without `--webpack`

- **What** — `README.md:274` deploys with `npx @cloudflare/next-on-pages@1`, and the README notes it invokes `next build` directly. The local `package.json` build passes `next build --webpack` because `next.config.ts`'s Turbopack-root workaround conflicts with the adapter's `outputFileTracingRoot`. Next 16.1.6 defaults to Turbopack. The adapter is not installed here (`node_modules/@cloudflare` absent), so the production build was not reproduced.
- **Why it matters** — either the README is stale or production builds with a different bundler than anything tested locally.
- **Next step** — run the documented deploy command in a scratch copy (or read the adapter source for the build it invokes) and pin the command.

## Verification notes

- The first pass of the boundaries slice claimed `/api/dev/profile` was public and rated the dev-tool leak high. Checking the worker showed the route is 404 outside localhost; A8 is the corrected, downgraded finding.
- Spot-checked during assembly: `_QuizController.tsx` line count and 53 `useState` declarations; `eslint.config.mjs` ignore list; the `mod` literal in `_Modals.tsx:361`; the unconditional GA4 script; the unvalidated `setUserAnswers(data.userAnswers)`; the `lib/api.ts` import of `_helpers`; the counts 96 TSX files / 13 using next-intl / 17 `next/link` / 5 `i18n/navigation`; the 64 source lint errors.
- Not re-verified line-by-line: all subagent-cited line numbers outside the spot-check list.

## What I did not look at

- Runtime performance, bundle sizes, Core Web Vitals, actual render cost — no browser run, profiling or Lighthouse pass.
- Browser behaviour of the quiz, export/download path, keyboard flows, reduced-motion, or the existing modals — no browser evidence; all a11y findings are from source reading (no screenshot).
- API worker implementation beyond the endpoints named above; the `theocompass-api` test suite was not re-run.
- D1 migrations / seed — outside the frontend.
- The Cloudflare Pages deployment (A23 is UNVERIFIED).
- Auth threat modelling beyond noting the client gate is not a security boundary.
- `scripts/` beyond the checks named.

## Suggested order if this becomes work

1. A2 — make lint readable (ignore generated dirs), then CI + a first pure-module test. Everything else gets safer once this is red-capable.
2. A8, A9, A12, A14 — small, high-value (dev surface, resilience, focus trap, consent).
3. A3 + A4 + A5 — one network layer and a typed result path; this is the load-bearing refactor.
4. A1 + A6 — reducer + single data owner for the quiz (A1 is large; do it after A3–A6 boundaries are known).
5. A7 — one auth/gate hook.
6. A10, A11, A15, A16 — i18n coherence, then A13, A17–A22 cleanups.

## Completion report

```text
Status: PASS
Result: Read-only architecture audit delivered — 23 ranked findings (2 high / 13 medium / 8 low), with baseline measurements, corrected claims and suggested order.
Changed: docs/audits/2026-12-14-frontend-architecture.md (new); output/frontend-audit/* (ignored scratch: 3 slices + build.log)
Checks: cd frontend && npx tsc --noEmit -> exit 0; npm run build -> exit 0 (changelog check + 8/8 changelog tests + tokens 0 regressions + next build); npm run check:tokens -> exit 0; npm run lint -> exit 1 (39,958 problems; source-only 64 errors + 8 warnings); frontend tests -> none exist; no browser run (no UI evidence claimed)
Skipped: API suite and D1 checks (out of frontend scope); browser screenshot/profiling; adapters not installed, so the deploy path is UNVERIFIED.
Risk: line numbers are as of bd28506; subagent-sourced line cites were spot-checked, not all re-verified; severities are judgement calls.
```
