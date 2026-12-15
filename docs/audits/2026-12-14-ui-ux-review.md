# UI/UX review — 2026-12-14

Read-only review of the Next.js frontend for UI/UX consistency, accessibility and improvement
opportunities, run on 2026-12-14. Measured against `main` at `13ac3e2` (dirty only by two untracked
`data/i18n/.~lock.*` files). No source file was changed by this review; this report is the only
tracked addition.

Three independent slices were produced read-only — marketing pages, quiz/results flow, and
admin/feedback/shared primitives — then merged, de-duplicated and spot-checked. Live evidence
came from the production build (`next start -p 3007`) in Chromium via Playwright at 1440×900 and
390×844, `axe-core` (WCAG 2.0/2.1 A+AA + best-practice) on the routes listed below, and targeted
probes (header links at 820px, quiz autosave and focus after Next, changelog scroll). Screenshots
are kept in the git-ignored `output/ui-review/shots/`.

Limits: no screen reader or real mobile device was used; the gated admin/feedback screens were
source-reviewed only; axe covers automated checks only. `zh-Hans` being an empty catalog is the
documented preview state (`docs/I18N.md`) and is not counted as a bug.

## Baseline

- Every sampled route returned 200 with no console errors; no horizontal overflow at 390 or 1440.
- Screens: home, denominations, denomination detail, quiz (mode select, tutorial, question,
  answered question, results), roadmap, changelog, admin gate, feedback gate — desktop and phone.

| Route | axe-core violations |
|---|---|
| `/` | `label-content-name-mismatch` ×2 (Support callout links), `region` ×17 |
| `/denominations` | `color-contrast` ×1 (4.09:1 family count), `heading-order` ×1, `label-content-name-mismatch` ×1, `region` ×2 |
| `/denominations/[id]` | `label-content-name-mismatch` ×1, `region` ×1 |
| quiz mode-select | `region` ×1 |
| quiz question (phone) | none |
| quiz results (phone) | `color-contrast` ×1, `label-content-name-mismatch` ×1 |
| `/roadmap` | `color-contrast` ×1 (2.96:1 counter), `label-content-name-mismatch` ×1, `region` ×1 |
| `/changelog` | `label-content-name-mismatch` ×195 (permalinks), `region` ×1 |
| admin gate | `region` ×1 |
| feedback gate | `region` ×2 |

Live probes:

- Header at 820px shows only the wordmark — no nav links, no hamburger.
- Quiz: after choosing an answer (and sliders) and before Next, localStorage held no quiz entry;
  reloading after picking on Q2 resumed Q2 with nothing selected.
- After Next, `document.activeElement` was `BODY`; the question heading changed with no live
  announcement.
- Scrolled changelog: the sticky month bar slides under the masthead (header z-30 vs bar z-10).

## Done well

- The design system is not decorative: tokens are followed, `npm run check:tokens` stays at zero
  pinned occurrences, and shared primitives are real primitives (`_Button`, `_Dialog`,
  `_Section`, `_Heading`, `Container`).
- `Dialog` and `MobileMenu` share `useModalA11y` (initial focus, focus return, Escape, Tab trap,
  scroll lock); `MobileMenu` uses `aria-modal` and a focusable panel.
- Quiz answer controls are real radio/checkbox roles with `aria-checked`, roving tabindex and
  arrow-key handling; `Context` uses `aria-expanded`/`aria-controls` with a genuinely `hidden`
  panel; hidden export cards are `inert` + `aria-hidden`.
- The post-quiz feedback form remembers a submit per run, focuses its `role="status"`
  confirmation, and its denomination picker is a proper combobox/listbox.
- Admin tables: sortable `<th><button aria-sort>` headers, URL-persisted filters/sort/page with
  removable chips, and a centralized pager.
- The denomination matrix has real cell buttons with accessible names, Escape to revert a draft,
  sticky header + first column, and `aria-live` pending counts.

## P1 — fix first

**U1. Tablet navigation dead zone (768–1023px).** At 820px the header shows only the logo; there
are no links and no hamburger. Desktop nav starts at `lg` (`_SiteHeader.tsx:92`); the mobile menu
ends at `md` (`_MobileMenu.tsx:59`, breakpoint at `:48`). Affects every page that uses
`SiteHeader`. Fix: one breakpoint contract — keep the band below `lg` (drawer until `lg`, nav from
`lg`), and update the comments that claim the opposite.

**U2. `/roadmap` has no site navigation at desktop and no shared footer; `/changelog` keeps a
bespoke footer.** `_RoadmapExplorer.tsx:225-229` passes `nav={false}`, so at ≥1024px the header
carries only Back, logo, Moderate and Main page; `MobileMenu` is hidden by then. Neither
`/roadmap` nor `/changelog` renders `SiteFooter` (`changelog/page.tsx:229-239` is its own link
row). Fix: keep `nav={false}` (the row is full) but render `SiteFooter` on both; the footer
carries the three destinations at every width. The changelog's "Generated from Git · N commits"
line can stay inside the article.

**U3. "Progress is saved automatically" is false for the question in progress.** Only committed
answers and the index are stored (`_useQuizPersistence.ts:41-56`, the reducer commits the draft
only on `next`; `_quiz-state.ts:354-358`). Live: selecting an answer left no saved quiz entry;
reload after picking on Q2 resumed Q2 with no selection. Copy promises autosave at
`_ModeSelectView.tsx:23` and `_Modals.tsx:131`. Fix: persist the current draft alongside
committed answers (and save on the first pick), or change the promise.

**U4. Moving between questions drops keyboard focus and announces nothing.** The question block
is keyed by question id (`_QuizQuestionView.tsx:495`), so the focused Next button unmounts; the
only reaction is `window.scrollTo` (`_QuizController.tsx:683-687`). Live: activeElement is `BODY`
after Next. Fix: focus the question heading on index change (add `tabIndex={-1}`, a ref and an
effect) and add a polite live region for "Question N of M".

**U5. Moderator edits can be lost silently.**
- The matrix is keyed by `matrixSignature(...)` (`_DenominationMatrixPage.tsx:345-355`); a filter
  change reloads and remounts it (`:181-186`), dropping pending cell edits. The page has no
  unsaved guard.
- The guard (`_useUnsavedChanges.ts:11-58`) only covers links and `beforeunload`. Dirty state in
  `_QuestionEditor.tsx:211-212` omits `ScoringMatrix` / `HiddenScoringMatrix` drafts
  (`:565-566`, `:979-980`); `_DenominationEditor.tsx:137-138` omits `SourcesPanel` edits.
- `_ModHeader.tsx:64-75` Back uses `router.back()` and `:77-83` Lock resets state — neither is an
  anchor, so both bypass the guard.

Fix: make dirty state a page-level registration (sections report dirtiness), route Back/Lock
through the same confirm path as link navigation, and either guard matrix filter changes or keep
drafts per filter with a visible pending count.

## P2 — noticeable UX and consistency gaps

**U6. Results leave dialog misstates what is saved.** Results are persisted before the results
view appears, yet `_Modals.tsx:175-176` says "Saving keeps these results… Leaving without saving
deletes them" and offers `Stay / Don't save / Save results` (`:159-177`). Fix: state that results
are already saved in this browser and offer `Stay / Leave / Delete saved results` (the delete act
named for what it is).

**U7. Feedback asks about a "top match" that may not be the top match on screen.** `_ResultsView.tsx:212-213`
passes `results[0]` (unfiltered, tradition-only) while the dashboard shows the filtered and
family-aware list built at `:104-124`. With "Active only" or "Rank by: Families" the prompt
contradicts the page and records a judgement about a different entry. Fix: pass the same top
entry the dashboard displays, labelled by what it is.

**U8. Result filters appear on tabs where they do nothing.** `_ResultsDashboard.tsx:406-428`
renders Status / Rank by / What these mean on every tab, including Labels and Share whose panels
rank nothing. Fix: render the row only for Matches/Fingerprint (or disable with a note).

**U9. No way to review or amend answers after a successful result.** "Back to the quiz" exists
only in the calculation-error branch (`_ResultsDashboard.tsx:343-346`); the successful view
offers only "Retake the quiz", which opens the destructive restart. The reducer's `backToQuiz`
path is unreachable from success. Also the restart dialog says the quiz "starts again at
question 1" (`_Modals.tsx:337-339`) but actually returns to mode select and the walkthrough
(`_quiz-state.ts:413-422`, `_QuizController.tsx:468-471`, `_InstructionsView.tsx:65-77`). Fix:
expose "Review answers" separate from "Retake from scratch"; correct the restart copy (or skip
the tutorial on a retake).

**U10. All three image downloads fail silently.** `_QuizController.tsx:814-840`, `:846-869`,
`:871-893` only `console.error`; `handleDownloadImage` returns a boolean that
`_ResultsDashboard.tsx:300-306`, `:384-396` never reads. On failure the button flashes
"Generating…" and nothing appears. Fix: surface an inline error ("Couldn't create the image —
try again or take a screenshot") from all three handlers.

**U11. Failure states that are not announced, or are hidden.**
- Feedback send failure replaces the whole form (unmounting the focused submit button) with an
  error card that has no `role="alert"` and no focus move (`_PostQuizFeedback.tsx:1010-1032`);
  tutorial load error is a plain div (`_InstructionsView.tsx:442-455`).
- The matrix renders its error only in the `data === null` branch (`_DenominationMatrixPage.tsx:339-343`),
  while `load()` (`:124-143`) leaves stale data in place on failure — a failed filter refresh
  leaves the old matrix on screen with the new filter active and no message or retry.
- Fix: `role="alert"` (or live region) and focus the heading on entering failed states; show a
  banner above existing matrix data with Retry and mark it stale.

**U12. Directory filter drops the family when searching or sorting; two look-alike "Clear"
links.** The form has hidden inputs for `status` and `from` but not `family`
(`denominations/page.tsx:399-400`); the family is carried only by links. Searching or sorting
while inside a family silently leaves it. "Clear" beside the search (`:312-314`) clears the
family, while another "Clear" in the filter row clears everything (`:445`); "Clear filters" at
`:478` is the only clearly named one. Fix: keep `family` in the form; give the family-removing
control a name that says so.

**U13. Denomination detail hides most metadata below 1024px.** `<aside className="hidden lg:block">`
(`denominations/[id]/page.tsx:619`) holds Family / Region / Founding / status; the hero only
shows family·region (`:490-492`). On tablet and phone the founding year and status vanish
entirely. Fix: show the aside content in the flow below `lg` (or in the hero meta).

**U14. Most of the landing page sits outside `<main>`.** `page.tsx` opens `<main id="main-content">`
at `:77` and closes it at `:157` after the hero; the products, LiveStats, SupportCallout,
TraditionsPreview and RoadmapMilestones sections (`:160-221`) are outside it. This is the source
of axe `region` ×17 and means the skip link only reaches the hero. Fix: wrap the hero and every
section up to `SiteFooter` in one `<main>` (the hero's own positioning wrapper becomes an inner
`div`).

**U15. The global skip link targets `#main-content`, which most admin/mod pages do not have.**
`layout.tsx:90-95` renders the skip link on every route; only `_AdminLanding.tsx` and public
pages give their `<main>` the id. Missing in, e.g., `_QuestionList.tsx:419-420`,
`_QuestionEditor.tsx:367`, `_DenominationList.tsx:338`, `_DenominationMatrixPage.tsx:386`,
`_FeedbackQueue.tsx:553`, and every gate screen (`_AdminGate`, the page-level gates at lines
like `_DenominationEditorPage.tsx:97`, `_QuestionList.tsx:398`, `_FeedbackQueue.tsx:242`). Fix:
add `id="main-content" tabIndex={-1}` to every `<main>` (grep showed ~20 occurrences across 10
files).

**U16. The three async strips on the landing page behave differently and shift layout.**
`_LiveStats.tsx:69-70,104` renders nothing while loading or on error;
`_TraditionsPreview.tsx:66-96` is blank while loading, shows an error at `:98-102`, has no
empty state for `[]`, and the section keeps a static "Eight families…" line;
`_RoadmapMilestones.tsx:55-86` silences the failure and reveals counts. Nothing reserves height.
Fix: one async-state pattern (reserved box + skeleton → content | compact error with retry) for
all three.

**U17. axe `label-content-name-mismatch` — accessible names that drop visible text.**
- `_SupportCallout.tsx:78` label "Support TheoCompass on Ko-fi (opens in a new tab)" vs visible
  "Support on Ko-fi"; compact variant at `:40` vs visible "support TheoCompass on Ko-fi".
- `_SiteHeader.tsx:65` logo label "TheoCompass home" while `/roadmap` shows the visible wordmark
  plus "ROADMAP" suffix. Dropping the `aria-label` and letting the children be the name fixes it.
- `changelog/page.tsx:109` `aria-label="Permalink to <subject>"` omits the visible `#hash`
  (195 links). Include the hash in the name, or drop the aria-label and add an `sr-only`
  "permalink to <subject>" beside it.

**U18. Contrast failures.** Roadmap active status counter "61": `text-paper/70` on accent
(`_RoadmapExplorer.tsx:120`) = 2.96:1. Selected family count: `text-ink-muted` on
`bg-cerulean-200` (`denominations/page.tsx:344`) = 4.09:1. Fix: use full `text-paper` (or a
token verified ≥4.5) for the counter and a darker ink for the count on the active family.

**U19. Directory card headings skip a level.** Cards use `Heading level={3}`
(`denominations/page.tsx:504`) under the page `h1` with no `h2` between → axe `heading-order`.
Fix: make the cards level 2 (they are the top-level results), or add an explicit `h2` for the
results region.

**U20. Changelog's sticky month bar slides under the masthead.** Month row is `sticky top-0
z-10` (`changelog/page.tsx:141`), the shared header is `sticky top-0 z-30` and 59.6px tall.
Verified live and in the scrolled screenshot. Fix: `top-14` (or measure the masthead via a CSS
variable and use that) so the bar parks directly below the header.

**U21. Masthead and body column widths disagree on `/` and `/changelog`.** Home header uses
`width="page"` (`page.tsx:72`) while the hero and landing body use `article` (`page.tsx:106`);
changelog header `width="page"` (`:160`) vs body `width="article"` (`:162`). This contradicts
`docs/DESIGN_SYSTEM.md` ("a page's masthead uses the same width as its body — that is what makes
two left edges agree at 1440px"). Fix: set both headers to `article`.

**U22. One-click destructive admin actions without confirm or undo.** `_SourcesPanel.tsx:184-210`
deletes a source reference immediately (buttons `:260-270`, `:315-326`);
`_FeedbackQueue.tsx:487-514` hides/unhides immediately (buttons `:361-385`) and the copy notes
that hiding removes it from the published aggregate. Fix: confirm before deleting a reference
and before hiding exported feedback, or offer an Undo toast before the write settles.

**U23. Validation summary caps at three errors and disables Save, with no way to see the rest.**
`_QuestionEditor.tsx:617-634` and `_DenominationEditor.tsx:603-626` render `errors.slice(0, 3)`
plus a plain "and N more"; Save is disabled by `!panelOk` (`_QuestionEditor.tsx:402`, `:817`;
`_DenominationEditor.tsx:341`, `:597`, `:842`). Fix: expandable summary listing all errors and
warnings, each linking/scrolling to its field.

**U24. i18n preview navigation leaves the locale, and two pages ignore the catalogs.**
`zh-Hans` is reachable by URL, but shared primitives use plain `next/link` / `next/navigation`
(`_Button.tsx`, `_SiteFooter.tsx:3-4`, `_Breadcrumbs.tsx`, `_TraditionsPreview.tsx`, the detail
page) and the filter form's action is unprefixed, so links from `/zh-Hans/...` drop to English.
Landing and changelog copy is hardcoded English although `en.json` has unused `home` (17 keys)
and `changelog` (23 keys) namespaces. Also `_ModeratorLink.tsx` links to unprefixed `/admin`, and
`error.tsx:31-49`'s CTA to `/christian-denominations` drops the prefix. Fix: route shared
primitives through `i18n/navigation` and `useRouter`; feed the existing namespaces; keep this
scoped as preview-quality work.

## P3 — polish and drift

| # | Finding | Where | Fix |
|---|---|---|---|
| U25 | Touch targets below 44px: Back 36px, Moderator 32px, menu button ~36px, Clear links 32px | `_BackButton.tsx:32`, `_ModeratorLink.tsx:18`, `_MobileMenu.tsx:69`, `denominations/page.tsx:282,312` | `min-h-11` / `min-w-11` hit areas; keep the visual size; verify header row fits |
| U26 | Unavailable quiz modes are `aria-disabled` but still clickable and open a blocking `window.alert()` pointing at a subreddit | `_ModeSelectCards.tsx:31-36,83` | real `disabled`, inline "coming soon" note, non-blocking link |
| U27 | Report-issue radiogroup has no arrow-key roving (every radio a tab stop); "None of the above" gives the group two tab stops | `_ReportIssue.tsx:302-334`, `_QuizQuestionView.tsx:245-248,394-398` | reuse the quiz roving-radio helper; include none-of-the-above in the tab-stop calculation |
| U28 | Denomination tabs use `role="tab"/aria-selected` on full-page links, with no tabpanel or arrow keys | `_DenominationTabs.tsx:23-49` | `nav aria-label="Denomination sections"` + `aria-current="page"`, or a real tab widget |
| U29 | Question scoring matrix scrolls its column headers away; the denomination matrix is sticky | `_ScoringMatrix.tsx:425-446` vs `_DenominationMatrix.tsx:522-544` | bounded scroll box with sticky `thead` + first column, same pattern |
| U30 | Denomination list shows validation detail only in a hover `title`; the mobile card omits Active status that the filter uses | `_DenominationList.tsx:116-128,501-520` vs `_QuestionList.tsx:153-158` | render first error inline; include status in the mobile card |
| U31 | Four code gates use different labels ("Moderator code" vs "Access code"), `autoComplete` (current-password vs off), and busy treatment (no spinner on admin gates) | `_AdminLanding.tsx:186-203`, `_AdminGate.tsx:42-58`, `_FeedbackQueue.tsx:283-300` | one shared gate with one label, autocomplete policy and `loading` state |
| U32 | Error boundary copy is quiz-specific on internal pages ("Your saved quiz progress…", "Back to the quiz") and its CTA drops the locale; moderator copy mentions "slice 3" | `error.tsx:31-49`, `_QuestionCreatePage.tsx:89` | neutral copy + locale-aware home link; remove internal jargon |
| U33 | Roadmap status filter uses a different visual language from the directory pills (11px caps vs 13px sentence case) and hardcodes "All" | `_RoadmapExplorer.tsx:57-63,106-110` vs `denominations/page.tsx:409-431` | reuse one filter-pill primitive and its translated labels |
| U34 | Duplicate quiz destination: "The quiz" nav link beside the "Start the quiz" CTA (header and drawer) | `_SiteHeader.tsx:94-109`, `_MobileMenu.tsx:102-135` | drop the quiz item from the link list when the CTA is present |
| U35 | Duplicated primitives: detail-page breadcrumb `<nav>` instead of shared `_Breadcrumbs`; `_ExpandAll` raw button; mobile filter disclosure is JS-only and hidden on phones without JS | `[id]/page.tsx:516-544`, `_ExpandAll.tsx:21-34`, `_FilterDisclosure.tsx:11-36` | reuse shared components; make the mobile disclosure a `<details>` or always-visible filters |

## Suggested fix order

1. **Group 1 — navigation and accessibility structure:** U1, U2, U21, U20, U14, U15, U4, U17, U18,
   U19. Split into slices: (a) header/drawer breakpoint + roadmap/changelog footer + masthead
   widths; (b) home `<main>` + admin/mod `#main-content`; (c) question focus + live region;
   (d) accessible names, contrast, heading level, changelog sticky offset.
2. **Group 2 — truthful quiz state and copy:** U3, U6, U7, U8, U9, U10, U11 (quiz parts).
3. **Group 3 — directory and admin data safety:** U12, U13, U5, U22, U23, U11 (matrix part).
4. **Group 4 — polish/consolidation:** U16, U24–U35.

## Fix status (2026-12-15)

Groups 1–3 landed in `4d07dff` (changelog snapshot refreshed in `b31eb08`). Group 4 is the final
polish pass. Every finding below is fixed; the probes, axe checks and build results for each group
are recorded in the session's completion reports.

| # | Status | Fixed by |
|---|---|---|
| U1 | Fixed | Header and mobile drawer share the `lg` (64rem) breakpoint; tablet nav and footer consistent (Group 1a) |
| U2 | Fixed | Shared `SiteFooter` and site nav added to roadmap/changelog chrome (Group 1a) |
| U3 | Fixed | Per-question draft is stored with the quiz progress; reload restores the selected answer (Group 2a) |
| U4 | Fixed | Focus moves to the next question heading; live region announces “Question n of 30” (Group 1d) |
| U5 | Fixed | Dirty guards on editors, scoring, sources, matrix and ModHeader Back/Lock (Group 3d) |
| U6 | Fixed | Leave dialog distinguishes saved and unsaved results; saved results keep answers (Group 2b) |
| U7 | Fixed | Feedback card receives the top match shown on screen (Group 2c) |
| U8 | Fixed | Status/Rank controls render only on the Matches tab (Group 2c) |
| U9 | Fixed | Review answers returns to the quiz with saved results intact (Group 2b) |
| U10 | Fixed | Export failure text is shown inline in the results header (Group 2d) |
| U11 | Fixed | Feedback failure is a focused `role="alert"`; tutorial error announces and offers Try Again; source-panel notices always render (Groups 2e, 3c) |
| U12 | Fixed | Directory GET form carries family and other parameters; banner and link clears are specific (Group 3a) |
| U13 | Fixed | “The record” metadata renders below the hero at all widths (Group 3a) |
| U14 | Fixed | Landing page is one real `<main id="main-content">` and the skip link lands there (Group 1b) |
| U15 | Fixed | Admin and moderator pages carry `#main-content` (Group 1c) |
| U16 | Fixed | Landing async strips have explicit loading, error/retry and empty states without layout shift (Group 4c) |
| U17 | Fixed | Accessible names include visible text; decorative/duplicate labels handled (Group 1e) |
| U18 | Fixed | Contrast failures corrected and re-checked with axe (Groups 1e, 4e) |
| U19 | Fixed | Directory card headings use the right level (Group 1e) |
| U20 | Fixed | Changelog month bar sticks below the masthead border (Group 1a) |
| U21 | Fixed | Masthead and body columns share one width on home and changelog (Group 1a) |
| U22 | Fixed | Hide feedback and delete source confirm through the shared Dialog; one request only on confirm (Group 3c) |
| U23 | Fixed | Validation summaries show every finding and focus the field it names (Group 3e) |
| U24 | Fixed | Shared primitives and admin/public links use `i18n/navigation`; home and changelog read their catalogs (Groups 4d, 4e) |
| U25 | Fixed | Back, moderator, menu and clear controls get 44px hit areas (Group 1f) |
| U26 | Fixed | Unavailable modes are real disabled buttons with an inline note and a link instead of `alert()` (Group 4a) |
| U27 | Fixed | Report-issue radios share the roving-tabindex helper; “None of the above” counts as one stop (Group 4a) |
| U28 | Fixed | Denomination views are plain nav links with `aria-current` (Group 4a) |
| U29 | Fixed | Scoring matrix scrolls inside a bounded box with a sticky header and first column (Group 4b) |
| U30 | Fixed | Denomination list renders the first validation error inline; mobile card shows Active/Historic (Group 4b) |
| U31 | Fixed | One `_CodeGate` primitive: “Moderator code”, `autocomplete="current-password"`, Lock icon, busy spinner/label and disabled input (Group 4b) |
| U32 | Fixed | Error boundary copy is neutral, its link is locale-aware; moderator copy drops internal jargon (Group 4c) |
| U33 | Fixed | Roadmap status filter uses the shared `_FilterPills` and the `roadmap.status_all` catalog key (Group 4b) |
| U34 | Fixed | The duplicate “The quiz” item is removed from header and drawer; the CTA stays (Group 4a) |
| U35 | Fixed | Detail page uses shared `Breadcrumbs`/`ExpandAll`; mobile filters render as a `<details>` and work without JS (Group 4c) |
