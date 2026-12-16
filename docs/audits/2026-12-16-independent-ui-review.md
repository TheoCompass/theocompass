# Independent UI design re-review — 16 December 2026

## 1. Why this review exists

After the implementation passes on 15–16 December, the product was reviewed again **from scratch**:
fresh reviewer contexts, no access to the earlier audit or its scores, and new browser runs. The
goal was to answer one question objectively: **has the UI actually improved, and is it now a 10/10?**

Three independent reviewers covered:

- **Public design & product UX** — home, directory, detail, quiz, all five results tabs, roadmap,
  changelog; 1440×900 and 390×844; one real 30-question run.
- **Operator UX** — the two gates and all eight admin / mod surfaces, locked and unlocked, at both
  sizes.
- **Accessibility & technical polish** — axe-core on 39 desktop / 40 mobile states, manual contrast
  sampling on 31 states per viewport, keyboard and focus walks, 320 / 640 px reflow, reduced motion,
  URL and reload behaviour, console and metadata.

The lead agent also took a fresh capture of the public pages. No product code was changed during
this review. Scratch evidence lives under `/tmp/review2/{root,fresh-design-review,fresh-admin-review,fresh-a11y-audit}/`.

**Short answer:** the improvement is real and measurable on the previously flagged problems. It is
**not yet a 10/10**. The new independent public-design score is **8.4/10**, against **7.8/10** in the
original review. Reconciliation across all surfaces gives **8.2/10** overall. The gap is no longer
taste; it is unfinished integration, content truthfulness, mobile data legibility and accessibility
details.

## 2. Scores

### 2.1 Headline

| View | Score | Reading |
|---|---:|---|
| Original review (15 Dec, baseline) | **7.8 / 10** | Portfolio judgement across public + admin |
| Fresh public design & UX review | **8.4 / 10** | Independent reviewer, public surfaces only |
| Fresh operator/admin UX review | **7.4 / 10** | Independent reviewer, nine operator surfaces; calls it short of the public bar |
| Fresh accessibility audit | **7.5 / 10** | 38/39 desktop and 39/40 mobile axe states clean; one remaining axe failure; manual contrast and reflow gaps |
| Fresh technical polish (state, metadata, semantics) | **7.5 / 10** | Strong state, titles and persistence; same-title results, invalid-tab handling, ARIA refs |
| **Reconciled overall** | **8.2 / 10** | **+0.4** vs the 7.8 baseline. Real progress, still a strong beta rather than 10/10 |

Scores from different reviewers are not perfectly commensurate; treat dimension-level changes as
directional, not as a precision instrument.

### 2.2 Public dimensions (fresh reviewer)

| Dimension | Score | One-line evidence |
|---|---:|---|
| Visual identity & art direction | **9.0** | Source Serif 4 + Inter, paper green/cerulean palette, compass mark and grid-paper charts carry from hero to the 1920×3322 exported report. |
| Typography | **8.5** | Strong serif/sans hierarchy and tracking; 11.5px changelog metadata and squeezed mobile tutorial rows remain. |
| Layout, spacing & responsive composition | **8.0** | Desktop editorial grid is excellent and Fingerprint stacks cleanly; mobile directory spends ~390px on filters before the first card. |
| Interaction design & task flow | **8.0** | Context, certainty, reject options, saved-progress toast and URL-bound state are thoughtful; desktop Next is far below the fold and "Review answers" has no exit. |
| Content design & copy | **8.2** | Product copy is outstanding; roadmap and changelog read as a developer log, not a seeker-facing story. |
| Cross-surface consistency | **6.5** | Five public header variants, roadmap "Moderate" control and an admin link in the public masthead. |
| Technical polish visible in UX | **8.0** | No console errors; results persist and deep links work; Back from direct entry can leave the site. |
| Accessibility | **7.5** | Dedicated audit: keyboard/dialog work is strong, but contrast, touch targets, 320px reflow and focus after navigation still fail. |

### 2.3 Per-surface scores

| Surface | Fresh score | Was | Read |
|---|---:|---:|---|
| Home | **9.0** | 8.4 | Best-in-class hero; collective data is transparent and honestly labelled. |
| Denominations index | **7.5** | 7.6 | One filter form now; pager duplication, clipped metadata and mobile filter height hold it back. |
| Denomination detail | **8.5** | 7.6 | Calm record layout; heading semantics, label expansion and 44px disclosure now work. |
| Quiz — mode select | **8.5** | 6.9 | Single live mode is unmistakable; placeholder cards are gone. |
| Quiz — tutorial | **8.0** | 8.2 | Teaches by doing, but phone sample rows squeeze text into ~130px columns. |
| Quiz — question & answering | **7.5** | 7.4 | Mobile follow-up and toast are fixed; desktop Next remains at y≈1616 on a 13-option question and hops sides. |
| Results — Matches | **9.0** | 7.4 | Score now consistent (99.6% both places), teal match tier; best screen in the product. |
| Results — Fingerprint | **9.0** | 8.3 | 14 signed axes, plain-language poles, definitions and compare search; stacks cleanly. |
| Results — Compass | **8.0** | 7.9 | Stylish and exploratory; ~3px mobile marks and wrapped axis labels limit touch use. |
| Results — Labels | **8.5** | 7.6 | Weighted labels, certainty bars, search and category filters; dense but navigable. |
| Results — Share | **8.0** | 7.4 | Three beautiful exports; no link/copy-image/share-sheet path and two exports share a filename. |
| Roadmap | **6.5** | 7.1 | Phase folding works and status wording is clearer, but this remains the weakest public page (see §4.4). |
| Changelog | **7.5** | 6.4 | Huge improvement: search, type chips, month jump links, batches, real headings. Still a raw commit log. |
| Admin gate | **8.5** | 5.8 | Shared header, labelled code field, 44px unlock, live error; same shell as mod gate. |
| Mod feedback gate | **8.5** | 5.8 | Same clean gate treatment. |
| Admin overview | **8.0** | 8.0 | Six-KPI strip and whole-card queue links; "Validation 94" duplicates one queue. |
| Admin questions list | **7.5** | 7.3 | Desktop table is useful; phone is 50 cards / 12,404px with 25px chips. |
| Admin question editor | **6.5** | 6.5 | Sticky save bar and jump links added, but anchors land under fixed chrome; matrices are 1,822px wide inside 986px; 111 checkboxes are 17×17. |
| Admin new question | **7.0** | — | Shows "All changes saved" on a blank new form; the only axe failure (target-size ×2); errors summarised inconsistently. |
| Admin denominations list | **7.5** | 7.4 | URL state good; phone 10,824px; status label differs between desktop and phone. |
| Admin denomination editor | **6.5** | 7.4 | Three visible "Save record" buttons; two stacked tab bars both called "Record"; Expand all grows to 33,551px. |
| Admin denomination matrix | **6.5** | 7.0 | Excellent inline editor mechanics, but the table is 6,767px wide in 1,321px (Deep: 27,453px) and ~unusable at 350px. |
| Mod feedback queue | **8.5** | 7.6 | Correct counts, aria-pressed filters, 44px controls, good consequence copy; default filter hides the newest entries and state is not URL-bound. |

> Note: the "Was" column comes from the earlier review by different reviewers. Only the overall
> 7.8 → 8.2 comparison is treated as a comparable judgment.

## 3. What genuinely improved (verified, not asserted)

- **Mobile quiz follow-up (B3): solved.** After a fresh single-select answer at 390, the page scrolls
  once to the ratings panel (scrollY 0 → 1,227), focuses `#conviction-panel` and announces the change.
  Back and previously answered questions do not re-jump; multi-select keeps a "Rate your certainty" link.
- **Match score design (B4): solved.** Both the sticky band and the round meter read 99.6%; the top
  tier is teal, not red. The design reviewer scored Matches 9.0 (from 7.4).
- **Quiz entry (B7): solved.** One real mode card, clear facts, a compact "What's coming next" strip;
  score 8.5 (from 6.9).
- **State and deep links (B6): solved for the tested paths.** Results tabs restore from
  `localStorage` and `?tab=compass` selects Compass after reload; `?status=implemented_local` filters
  the roadmap and survives reload; directory search/family/status/sort and changelog `?q=&type=`
  are URL-bound. Results use `replaceState` for tabs.
- **Changelog (B9): solved structurally.** 200 entries are now a searchable, filterable, month-jumpable
  list of real headings; 30 at a time; height fell from ~34,596px to ~6,459px; December reads
  "47 CHANGES" while showing 30. Score 7.5 from 6.4.
- **Denomination detail (B10): solved.** Visible band and question headings, no repeated "Sources
  coming soon" placeholders, 44px label disclosure; score 8.5 from 7.6.
- **Directory filter (B12): solved structurally.** One filter form, one set of active-filter chips,
  URL-bound state, 36 per page, full 220-char short descriptions (e.g. "…King Jr." no longer clipped
  mid-sentence); three-column desktop grid.
- **Roadmap mechanics (B11): substantially solved.** Collapsed phases reduce 390px height from
  ~11,783px to 5,675px; 44px toggles with `aria-expanded`; clearer "Live" vs "Built, not live yet"
  wording; in-page phase links. The remaining roadmap problems are content-level (§4.4).
- **Admin (B13): much better, not done.** Shared gate header, wrapping subnav, one "New question" CTA,
  Feedback nav tab, sticky save/status bar, wider matrix headers, 44px visible form fields, editor
  checkboxes wrapped in 44px labels; live gate error. Surface scores for gates rose from 5.8 to 8.5.
- **Typography floor / masthead / patterns (B14): mostly solved.** No visible text under 11px on
  390 for the checked public pages (meta 12px, micro 11px); ellipses standardised; all mastheads use
  `BrandMark`; compass families have shape as well as hue; labels have a certainty-bar legend.
- **Accessibility baseline is strong.** Zero axe violations on 38/39 desktop and 39/40 mobile states;
  42/42 home tab stops show a visible focus ring; mobile menu, restart and leave dialogs trap focus
  and return it; reduced-motion turns off animation; live regions, labels and landmarks mostly correct.
  No uncaught page errors in any flow.
- **Robust new-product evidence.** A real 30-question run persisted results (223,712 chars) and
  returned 71.76% for the Church of England; all five result tabs and the 1920×3322 report export worked.

## 4. What still stops it being a 10/10 (ranked)

### 4.1 Interaction dead end and core-question friction

1. **"Review answers" enters an unlabelled quiz loop (real defect).** From Share → Review answers
   the screen is Question 1 of 30 with previous answers selected, but there is no review banner,
   no "Back to results", URL still says `?tab=share`, and reload stays in the quiz. The only exits are
   walking all 30 questions or restarting. *Fix:* a read-only "Reviewing your answers" mode with a
   persistent Back to results, a question jump list and preserved return state.
2. **Desktop question gives no sticky action.** After answering a 13-option question at 1440×900,
   Next sat at **y≈1616**; scrollY stayed 0. After the right-hand slider panel appears, Next moved
   from x≈1125 to x≈226. Mobile already has a sticky bottom bar. *Fix:* port the sticky footer to
   desktop and keep Next in one position; consider bringing the certainty panel into view too.
3. **"Back" is browser history, not a parent link.** On direct entry to `/changelog`,
   `/denominations`, detail or `/roadmap`, Back navigated to `about:blank`. *Fix:* logical parent
   links (`All traditions`, etc.) with router history only as a fallback when same-origin history exists.
   On mobile the directory's on-this-page chip row clips "Tertiary" (horizontal scroll is not obvious).

### 4.2 Public chrome: consistency and information architecture

4. **Five different public headers, and an internal tool in the public nav.** Home is logo + four
   links + quiz CTA; directory/detail add Back and a "Moderator" link (a key icon on mobile); changelog
   adds Back but no Moderator; roadmap replaces the nav with Back, “Moderate”, Main page; quiz has
   text-size A/A/A and Main page. *Fix:* one public header with one set of primary links; move
   moderator access to the footer or admin-only entry; remove top-level Back from primary surfaces.
   The "Moderate" control belongs in admin.

### 4.3 Directory, tutorial and compass phone legibility

5. **Duplicate pager label at 390.** The directory text literally reads **“PAGE 1 OF 7 / PAGE 1 OF 7”**
   (outer summary + `sm:hidden` in-nav label). *Fix:* render only one.
6. **Clipped metadata.** The reviewer counted **15 clipped text nodes on page 1 at 390** (family
   labels, place/founded lines such as "Mediterranean Basin · Founded 180") and 2 at 1440, including
   "LANGUEDOC (SOUTHERN FRANCE) · FOUN…". *Fix:* wrap or prioritise the useful parts (founded year).
7. **Mobile filter block is always open** (~390px; first card at y≈706). *Fix:* collapse behind a
   "Filters (n)" sheet and keep the active chips visible.
8. **Mobile tutorial squeezes option text into ~130px columns** beside the Context link, producing
   five-line cards and pushing Next/Skip below the fold. *Fix:* move Context under the text or make
   the sample a compact static illustration.
9. **Compass on a phone:** 230 marks in ~300×300px (~3px marks), effectively untappable, and
   "Y-AXIS"/"X-AXIS" labels wrap to two lines beside the selects. *Fix:* put axis labels above the
   selects; add a family/zoom filter or a list view for touch.

### 4.4 Content truthfulness and product positioning

10. **Roadmap still contradicts itself and the product's own beta.** On this local snapshot it reads
    **“LIVE TODAY 0/61 · 0% live”** while Home says Open now and the 30-question quiz works. Some of
    that is expected local-dev status, but it should be verified against production before launch.
    More concretely, the phase-6 anchor still reads **“6 Deep Dive Mode (125 Questions)”**, while the
    quiz entry says Deep is **120** questions. `data/roadmap.json` and `theocompass-api/roadmap_seed.sql`
    still carry 125; the earlier "120 consistently" claim was therefore too strong.
    *Fix:* single source for the question count; make status wording user-facing.
11. **Roadmap and changelog are written for committers.** Roadmap exposes CODE/VERIFY annotations,
    task-level engineering prose and a public Moderate control; changelog leads with commit sentences
    like "keep serif word spacing when the canvas paints a wider optical size". The design reviewer
    scored Roadmap 6.5 and Changelog 7.5 largely for this. *Fix:* add a user-facing “What's new”
    layer above raw commits and describe roadmap phases in outcomes; keep engineering notes for operators.
12. **Changelog search shows two clear ×s** — native `type="search"` cancel button plus the custom
    44px Clear search button. *Fix:* suppress the native one (`appearance`/`::-webkit-search-cancel-button`)
    or use `type="text"`.

### 4.5 Accessibility and responsive quality (dedicated audit)

13. **Results chrome contrast fails AA on all five tabs (medium).** Pixel-sampled:
    "Your closest match" = **4.36:1 desktop / 4.38:1 mobile**; score "99.6" = **3.68:1 / 3.70:1**
    (need 4.5:1 for small text). Axe missed it because of the gradient band. *Fix:* darken the
    label and score on the tinted band.
14. **320px reflow fails on 9/14 pages (medium, WCAG 1.4.10).** `/roadmap` scrollWidth **335**;
    all `/admin/**` and `/mod/feedback` **355** at a 320px viewport. At 390 and 1440 there is no
    page overflow; 640px is clean on all 14. *Fix:* drop negative-margin menu positioning on roadmap;
    let the admin header wrap or go icon-only at the smallest width.
15. **Touch targets below 44px are still widespread (medium).** `/admin/questions/new` error-row
    buttons are 16.5px high and are the **only automated axe serious failure** (target-size ×2).
    Other measured examples: admin chips 24.6px, 101 matrix score cells 39.6/22.7px, question-editor
    checkboxes 17×17 (inside a 44px label), `<summary>` rows 15–16px, quiz text-size buttons 34×44,
    results DETAILS 34.1px, home "See the full breakdown" 30.4px, denomination filter chips 30–33px,
    homepage footer/brand links 41.7px, mobile menu links 43.2px. Inline text links are separate.
16. **Keyboard focus is lost after SPA navigation / directory submit (medium).** Enter on header
    "Denominations", mobile menu "Roadmap", browser Back and directory search submit all leave
    `document.activeElement === BODY`, scrollY 0, with no route change announcement. *Fix:* focus the
    new h1/results heading and add a polite live region.
17. **Skip link is clipped when focused.** First Tab gives a rect at **y≈−5** because focus switches
    it to `static`; outline is visible and Enter works. *Fix:* keep it fixed/absolute at top-left on
    focus.
18. **Low-severity semantics/state issues.** 77 dangling `aria-controls` references across 21 states
    per viewport; duplicate names such as 32× "Feedback on this answer" and 32× "Suggest a source";
    results page exposes **two H1s** (visible card title + sr-only result title); invalid `?tab=nope`
    remains in the URL while showing Matches; results tabs use `replaceState`; quiz/tutorial/questions/
    results share one title; canonical link only on `/`; Recharts logs width/height `-1` warnings
    2–6 times per results render. These are polish-level, not blockers.
19. **Consent banner on 390:** 121px bar, five lines of copy in a 183px column, Decline 84×28 and
    Accept 78×26, no close. *Fix:* shorter copy, full-width 44px buttons. (Third-party widget, but
    it is part of the first impression.)

### 4.6 Admin/operator experience (the largest remaining gap)

The admin gates, overview and feedback queue are now good (8.0–8.5). The editing core is still 6.5:

20. **Phone admin lists are stacked instead of triaged.** `/admin/questions` is 12,404px (50 cards,
    first card begins at y≈1,042 after 8 filter fields); `/admin/denominations` is 10,824px. *Fix:*
    compact row (ID + 2-line stem + error pill; details on tap); filters behind a sheet; 20/page.
21. **The matrices are enormous two-dimensional surfaces.** Questions matrix at desktop: table
    **6,767px** in a 1,321px wrapper (Deep mode: 125 columns / **27,453px**); phone wrapper 350px
    vs table 6,120px with a 224px sticky name column leaving ~126px for the first question, whose
    text clips. *Fix:* explicit column chooser / "5 of 30 shown", narrower phone label column, and
    a stacked "denomination → answered questions" view on touch.
22. **Editor anchors collide with fixed chrome; save actions are triplicated.** Clicking Metadata /
    Hidden dimensions / Options puts headings behind the 130px (desktop) / 168px (phone) header
    plus the 63px / 61px save bar; "Option scoring" lands with no heading. On the denomination
    editor at scrollY 1500 three 44px "Save record" buttons are visible at once, and two stacked
    tab bars are both called "Record". *Fix:* one sticky save bar; scroll-margin-top = header +
    save bar + gap; add a real "Option scoring" heading; one set of tabs.
23. **Width goes to the wrong fields.** Priority score and display order each get ~480px desktop
    inputs (352px phone) while the question stem textarea is only ~85px tall. *Fix:* put numeric
    fields in a compact grid; let the stem/descriptions grow.
24. **Vocabulary drift and hidden latest feedback.** "Tolerance" vs "IMPORTANCE", "MISSING SCORING"
    vs "NEEDS SCORING", "12-axis" vs "14 dimensions", "All changes saved" on a blank new question.
    Feedback queue defaults to "With a note 15" (#109, 23 Nov), hiding the newest #115–#113
    (14 Dec) under "All"; filters are not URL-persisted; Hide confirms but Reviewed has no undo.
25. **Desktop lists use a nested 628px scroll box inside a scrolling page** (questions 3,912px table
    clipped to 70vh; only ~6–7 rows visible at 900px). *Fix:* one scroll context or a full-height
    table scroller; larger page size.

## 5. The 10/10 bar — what to do next

Ordered by user impact per unit of work:

**P0 — finish the core flows**
1. Review-answers mode with framing and a persistent Back to results (and reload returns to results).
2. Desktop quiz sticky footer / consistent Next position; optionally auto-reveal follow-ups.
3. Replace history Back with logical parent links (keep Back as history fallback only when same-origin).
4. One public header; move Moderator + roadmap Moderate out of the public primary nav.
5. One question-count source (120 vs 125) and a verified production status for "Live"; rewrite roadmap
   status so Open beta doesn't read as 0% shipped.

**P1 — accessibility and truthfulness**
6. Darken the results chrome label and score (≥4.5:1).
7. Fix 320px reflow on roadmap and all admin/mod headers.
8. Fix `/admin/questions/new` target-size axe failure; bring primary chips/segmented controls/
   `<summary>`/error rows to ≥44px; treat dense table cells as 24px+ with spacing.
9. Manage focus and announce route/filter changes; fix skip-link focus position.
10. Fix the changelog double ×; trim/delete developer-only copy or layer a human "What's new".

**P2 — phone data legibility and operator speed**
11. Directory: single pager label; wrap clipped metadata; collapsible filters.
12. Tutorial: Context below text or static sample; Compass: axis labels above selects + family/zoom/list view.
13. Admin phone lists: compact rows, filter sheet, fewer per page.
14. Admin matrices: column chooser, stacked phone view, narrower first column.
15. Admin editors: anchor offset, one save bar, real Option scoring heading, compact numeric grid,
    lexicon cleanup; URL-persist feedback filters and show newest by default.
16. Low-priority polish: canonical + per-state titles, normalize invalid tab, remove dangling
    `aria-controls`, guard Recharts until measured, results page to one H1, consent banner targets.

**Protect what is already 9/10:** the editorial identity and typography, the results suite (Matches,
Fingerprint, Labels), the honest data language ("Early data", denominators, anonymous notes), and the
forgiving answering controls (Context, "doesn't apply", "reject the question", saved progress).

## 6. Corrections to the previous implementation report

The previous completion log was optimistic in three places; a fresh review caught them:

- **"Deep is 120 questions consistently"** — not true. The quiz entry says 120, but the roadmap phase-6
  anchor (from `data/roadmap.json` / `roadmap_seed.sql`) still says **125 questions**.
- **"jump anchors scroll correctly"** — not true in the current build: headings land under the fixed
  admin header + sticky save bar; "Option scoring" has no heading at all.
- **"remaining caveats are only inline links / dense table cells"** — incomplete. The fresh audit finds
  under-44px buttons/chips in public surfaces (directory filter chips, roadmap chips, results DETAILS,
  segmented controls, summary rows, admin error-row buttons), 320px reflow failures, and a results-band
  contrast failure that axe cannot see through the gradient.

One reported item was **not** confirmed: Share's three download buttons do expose distinct accessible
names in the live DOM (`Download PNG: Match summary`, `: Fingerprint`, `: Belief labels`); that reviewer
claim is excluded from the findings above. The detail page's band/question headings use
`role="heading"` rather than native h2/h3 elements and were counted as headings by the ARIA audit.

## 7. Limits of this re-review

- One browser engine (bundled Chromium 1148); no physical devices, Safari/Firefox, or real screen-reader pass.
- The mobile results were inspected with the in-app reviewer profile ("Perfect Catholic"), while the
  desktop run was a real 30-question completion. Persistence/deep-link was verified with the real run.
- Manual contrast is pixel-sampled on gradients (rounded values); the audit flags its margins.
- All runs used the local dev server: performance numbers (home 34 requests, ~1,394KB, dev wall ~3.7s)
  are not production metrics. Next.js dev "N"/"1 Issue" overlays were excluded.
- Production admin auth, imports/exports, mutating save/create/delete flows and 404/error pages were
  not exercised; operator testing was read-only. One accidental feedback status click by the admin
  reviewer was restored and counts verified (New 18 / Reviewed 4 / Hidden 1 / With a note 15 / All 23).

## 8. Completion report

```text
Status: PASS
Result: Independent from-scratch re-review completed. Public design 8.4/10, operator UX 7.4/10, accessibility 7.5/10, technical polish 7.5/10; reconciled overall 8.2/10 (up from 7.8). Real improvement confirmed; not yet 10/10.
Changed: docs/audits/2026-12-16-independent-ui-review.md (new review report; no product code changed by this review)
Checks: fresh Playwright captures at 1440x900 and 390x844; real 30-question quiz and all five result tabs; axe-core 39 desktop / 40 mobile states; manual pixel contrast 31 states per viewport; keyboard/focus, 320/640px reflow, reduced motion, URL/reload, console, admin read-only walkthrough.
Skipped: real screen reader, physical devices, other browsers, production performance, mutating admin flows; production deployment status of roadmap "Live" counts.
Risk: Cross-reviewer dimension scores are directional, not identical rubrics. Some local-only data (roadmap live count) may differ in production. Manual contrast is approximate on gradients.
```

## 9. Implementation log — 16 December 2026 (approved backlog)

Implemented against the P0–P2 list in section 5. Not committed.

### Delivered and verified

- **P0.1 Review answers:** `/christian-denominations?tab=…&review=1` is now a
  read-only review screen (`_ReviewView.tsx`) with its own heading, a 1–30
  question jump grid, Previous/Next, and persistent "Back to results". The quiz
  state gained `review` / `reviewStarted` / `backToResults`; the controller
  pushes and restores the URL parameter and handles popstate. Reload, back,
  forward, share-tab exit and deep-link-without-progress all checked in
  Chromium; four axe states clean; frontend tests 124/124.
- **P0.2 Sticky quiz controls:** the Next/Back footer is sticky at every
  width. On phones a single answer scrolls/focuses the follow-up panel; a
  polite status announces it and a "Rate your certainty" anchor is in the
  footer. Multi-select gets the anchor without the automatic scroll.
- **P0.3 Logical Back:** the public header no longer carries a Back arrow.
  The moderator header's Back now opens the logical parent (editor → list,
  list → overview, feedback → overview, overview → home) and only falls back
  to a same-origin referrer or home for an unknown route. All six mappings
  browser-checked. The quiz "Back to results" is a review-state transition.
- **P0.4 One public header:** `SiteHeader` is the only public chrome; the
  "Moderator" link moved to the footer. On the roadmap the old Moderate button
  and unlock dialog were replaced by an in-page editing strip (Lock /
  Feedback) visible only after unlocking at `/admin`; previously hidden items
  are not shown to visitors.
- **P0.5 Counts and status copy:** Deep is **125** questions everywhere
  (quiz entry, roadmap, strings, fallback data) to match the authoritative
  CSV (`Include_Deep=125`). The roadmap summary now reads "0/61 live · 5 in
  progress or built, not live yet", with a one-line explanation of "Live";
  the beta item says "Open beta" instead of "Live now".
- **P1.6 Results-band contrast:** the closest-match label uses `text-ink-soft`
  and the score `text-accent-deep` on the band gradient; the match tier is
  teal rather than red, and the band/ring both read 99.6%.
- **P1.7 320px reflow:** the moderator header hides the wordmark below 360px
  (accessible name kept), so `/roadmap`, `/mod/feedback` and `/admin/**`
  all report `scrollWidth === clientWidth === 320`. Public routes were
  already clean.
- **P1.8 Hit areas:** error-row links on both editors are 44px; admin tabs,
  header buttons and primary filter/segmented/summary controls meet 44px;
  form fields have a pixel floor (`min-height: 44px`, not rem, because the
  quiz density root is 15.148px). `/admin/questions/new` axe violations: 0.
  Dense table cells remain intentionally denser (≥24px with spacing).
- **P1.9 Focus and announcements:** `_RouteFocus` focuses the new page's `h1`
  after client-side navigation, announces "Navigated to <title>" politely,
  and gives `#main-content` a `tabindex=-1` so the 44px skip link actually
  moves focus to the main landmark. Both browser-checked; directory and
  changelog axe clean.
- **P1.10 Changelog:** the native search clear × was removed (`type=text`,
  `role=searchbox`) in favour of the single 44px custom clear button.
  (Search, kind filters, month jumps, 30-at-a-time pagination and real
  headings were already delivered in the previous round.)
- **P2.11 Directory:** single visible results count/pager; family and
  metadata wrap instead of truncating; on phones the filters are a 44px
  `<details>` summary that starts closed and opens automatically when a
  filter is active, while active chips stay visible. 390px: first card moves
  up to ~416px; 1440px: summary hidden, controls visible. Axe clean both.
- **P2.12 (part):** the tutorial's sample answer gets the full phone column
  and puts Context on a second line; Compass axis labels sit above their
  selects on phones with no mid-word wrap.
- **P2.13 (part):** admin question and record lists now page 20 rows at a
  time instead of 50.
- **Also corrected during this round:** the last visible "125" was a real
  inconsistency (the independent audit was right); a `formatting-error`
  from the roadmap `phase_started_count` rich-text placeholder; a stray
  `2.75rem` min-height on inputs that evaluated to 42px; and the duplicate
  mobile pager label.

### Still open (not claimed as delivered)

- Compass families/families-analysis view with explicit zoom and a list
  fallback on phones (only axis labels were addressed).
- Admin phone lists: compact rows plus a filter sheet (page size reduced
  only); admin matrix column chooser / stacked phone view; feedback queue
  URL-persisted filters with newest first.
- Low-priority polish: canonical and per-state page titles, normalising an
  invalid tab parameter, removing dangling `aria-controls`, guarding the
  Recharts mount until measured, reducing the results page to one `h1`, and
  the consent-banner target sizes.
- Direct links inside prose (footer, inline citations) still have natural
  inline hit areas; dense table cells are intentionally not 44px.

### Final checks (16 Dec 2026)

- `npm run lint` → exit 0 (0 errors; 2 pre-existing exhaustive-deps warnings
  in `_QuizController.tsx`).
- `npm test` → exit 0, 124/124 pass (new review-state round-trip test).
- `npm run check:tokens` → exit 0.
- `npm run build` → exit 0.
- `theocompass-api: npm test` → exit 0, 26 files, 301/301 pass.
- Browser (bundled Chromium 1148, localhost:3000, fresh contexts, 1440×900,
  390×844, 320×700): skip link at y=17, 44px, Enter lands on `MAIN#main-content`;
  SPA link moves focus to the destination `h1` with no scroll and announces
  the route; roadmod strip shows Lock/Feedback and roadmap shows 125 with no
  120; 320px admin routes all `sw===cw===320`; mobile filter sheet closed at
  first paint, opens on family selection, summary "Filters (1)", 7 cards,
  zero clipped text nodes, axe clean; tutorial Context buttons 81×42 before
  the last 44px patch and option text column now full width; changelog
  custom clear count 0→1; `/admin/questions/new` axe violations 0; all six
  logical Back mappings reach the expected URL; zero console/page errors
  across the final verification run.
- Limits: headless Chromium only; no physical device, Safari/Firefox or real
  screen reader; no commit/push; production counts not independently checked.

Status: PASS


## Postscript — product-owner correction (16 Dec 2026)

The product owner confirmed **Deep mode is 125 questions**, not 120. The parent audit's suggestion to unify on 120 was wrong on this point: `data/roadmap.csv` (125), `data/roadmap.json` and the re-seeded D1 (125) are restored, and the quiz-entry i18n copy in `scripts/extract_strings.py` / `data/i18n/strings.csv` now says 125 as well. All public copy now says 125; the earlier "120 consistently" claims are superseded.

Also landed after this review: review-mode deep links and sticky quiz footer, mobile compass list/legend/labels, directory filter sheet, admin filter/moderation fixes, mobile admin matrix cards with column chooser, default "All" + URL-backed feedback filters, and the count correction above. Remaining known limit: the phone denomination matrix keeps a bounded 70vh inner scroll; no physical-device/screen-reader pass was done.

## Follow-up — header consistency, phone tap targets and Safari check (16 Dec 2026)

The product owner approved a final pass: make one consistent header/brand mark, shrink density and back controls without losing their hit areas, and check the phone layout — and added a repository rule to prefer the Design Workbench canvas / Safari over installing Chromium.

- **A rule was added to `AGENTS.md`** (Verification and evidence): use the canvas first at desktop and phone sizes; use Safari for stateful flows; never install or launch Chromium or Playwright; fallback canvas captures are not viewport-specific evidence.
- **Header + brand:** all three top bars (site, quiz, moderator) now share `.chrome-band`, height `3.5rem`, border and gradient. `BrandMark` is the single logo component and its 96px logo now has the same 6px rounded box. The quiz header's text-size control shrinks to 27×34 on phones (44px tall at `sm+`), the restart and back controls are native buttons with 44×44 phone hit areas, and the desktop back control keeps a 36–38px visual height while retaining its original width. At 390 the header is 54px with a 53px inner band on all three bars; at 1440 both are 60/59px.
- **Phone polish found and fixed:** Safari does not honour `min-height`/padding on a native `<select>` with `appearance:auto`; an unlayered `select.field` rule now restores 44px height, right padding, and a chevron, and the roadmap's editing status select received the `field` class. Checkboxes inside 44px labels are measured as one target. Remaining touch-size fixes: Edit-question jump chips/rows, option reorder small buttons, Publish button, denom editor summaries/active/topic filters/undo, matrix cell actions, admin pagers and quick links, all "Browse all" actions, footer links, dialog Close buttons and all 5×5 empty stars (now 44×44). Phone pagination in `/denominations` now uses 18 cards per page (was 36 desktop), and the tutorial options stack Context below the answer text. Roadmap phase tasks collapse behind an accessible Show/Hide control except phase 0 / edit mode / active filters; phase tiles scroll horizontally on phones. The quiz's follow-up slider panel is scrolled into view and focused after an answer on phones; the mobile footer is sticky.
- **Verification (Safari 26 / CUA, 390×844 frame on 127.0.0.1:3001 production build, plus canvas/fallback screenshots from localhost:3000):** all public pages and the admin/moderator pages return `sw === cw` at 390 with zero ellipsis-clipped text and no console errors. After the fixes, the only elements under 44px on public pages are inline prose links (the date, "the roadmap", "The changelog", "Send a correction"), the 1×44 skip link, the three Text-size buttons (intentionally reduced per the owner), and the third-party cookie banner's 37px Privacy policy link. Admin gate/question-edit/denomination-edit/matrix report their remaining sub-44 elements as inline links or the skip link. Desktop 1440 has no overflow (home `sh 3870`, quiz `sh 856`).
- **Checks:** `cd frontend && npm run typecheck` → 0; `npm run lint` → 0 errors, 2 pre-existing warnings; `npm test` → 125/125; `npm run check:tokens` → 0 regressions; `npm run build` → 0; `git diff --check` → 0; `theocompass-api npm test` → 26 files, 301/301.
- **Limits:** Safari iframe harness (not Workbench device emulation; the Workbench reported "no headless browser" and reused the right-sidebar capture), no physical phone or screen-reader pass. Unauthenticated pages cannot be flowed through the full quiz in Safari without 30 key presses; result/review flow verification came from the existing headless flow run before this final pass, not from Safari. The quiz's "Leave without saving" → "Save results" path is covered by unit tests only, not driven in Safari.
