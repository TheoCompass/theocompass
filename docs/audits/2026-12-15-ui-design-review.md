# UI design review — 2026-12-15

Read-only design review of the TheoCompass web UI, run on 2026-12-15 against `main` at `daa8b52`.
No application source was changed by this review; this report is the only tracked addition.

**Verdict: 7.8 / 10.** This is a genuinely designed product, not a themed template: the editorial
serif voice, honeydew paper, thin rules and instrument-like data surfaces are distinctive and
consistent. What holds it back from a 10 is mostly *finish*, not taste: mobile hit areas, one
obscuring toast, follow-up questions that hide below the fold, state that does not survive a
refresh, a few contradictory or truncated pieces of information, and admin screens that were not
designed to the same bar as the public pages.

The 2026-12-14 review's 35 findings are all marked fixed; this was a fresh pass, not a re-count.
Residual and new issues are listed below with the evidence and an acceptance test for each.

---

## 1. What was reviewed, and how

| Area | Surfaces |
|---|---|
| Public routes, 1440×900 and 390×844 | `/` · `/denominations` · `/denominations/DENOM_007` (Ante-Nicene Church) · quiz mode select · `/roadmap` · `/changelog` · `/admin` gate · `/mod/feedback` gate |
| Interactive states | quiz tutorial · question unanswered · question answered (desktop + phone) · saved toast · results: Matches, Fingerprint, Compass, Labels, Share (desktop + phone) |
| Moderator areas, 1440×900 and 390×844 | `/admin` overview · question list · question editor CHR_01 · denomination list · denomination editor DENOM_188 · denomination matrix · `/mod/feedback` queue |

Method: Playwright in Chromium against the running local Next.js dev server (`http://localhost:3000`),
full-page and viewport screenshots (104 images), DOM measurements (hierarchy, fonts, hit-area
rectangles, scroll widths, heights), and `axe-core` 4.10.2 (WCAG 2.0/2.1 A+AA + best practice).
The gates were opened with the local fallback code shown on the gate page; no production data was
touched. Scripts and screenshots live in `/tmp/review` (outside the repo).

**Baseline results**

- Every baseline route captured (the 8 public routes, both widths) and every admin surface returned
  200 with no console errors and no page-level horizontal overflow at 390 or 1440.
- `axe-core`: **0 violations on every admin surface** (7 × 2 viewports), on all result tabs at both
  widths except Matches, and on every public route at both widths except one mobile home issue.
  Three real accessibility defects remain (see B5).
- Home pages needed scrolling before a full-page capture: two home sections use
  `animation-timeline: view()` reveal animations in `frontend/app/[locale]/globals.css`
  (~lines 990–1045). They are fine in a real scroll (verified by scrolling capture), but
  full-page screenshots at scroll-y 0 show blank bands. Not a bug; noted so the next reviewer
  does not chase it.

**Limits:** no real screen reader, no physical device, no production build or performance score
(local dev timings are not representative). Axe catches only a subset of accessibility issues.
Scores are informed judgement, not a formula.

---

## 2. Scores

### 2.1 By dimension

| Dimension | Score | Why |
|---|---:|---|
| Visual identity & art direction | **8.8** | Distinctive and confident: Source Serif 4 display, Inter, honeydew paper, deep navy, cross/compass hero, thin rules, sparing elevation. Cohesive from home to footer. |
| Typography | **7.8** | Good serif/sans pairing and hierarchy on marketing and results. Weakest at the bottom: 10–11.5px metadata is used heavily and some is actual content, not fine print. |
| Layout, spacing & responsive composition | **7.9** | Public pages reflow cleanly (cards → stacks, quiz cards → rows, chart/selectors fit 390). Loses marks for large dead zones and mixed container widths on results, and the clipped admin subnav at 390. |
| Interaction design & task flow | **7.6** | The quiz idea (answer → certainty → tolerance) is excellent and the result tabs are a strong product. Hurt by the toast covering answers, mobile follow-ups below the fold, non-shareable filter/tab state, and the placeholder-heavy quiz entry. |
| Accessibility | **7.5** | Strong semantic baseline and a clean axe run almost everywhere; skip links, names, headings largely fixed. Residual: touch targets under 44px at 390 throughout, one contrast failure, one keyboard-inaccessible scroll carousel, three identical button names. |
| Content design & copy | **7.5** | The voice is human, honest and unusually clear ("Built for informed decisions, not persuasion"). Docked for internal jargon on gates/admin, repeated "Sources coming soon", inconsistent roadmap status vocabulary, and clipped change descriptions. |
| Cross-surface consistency | **7.7** | Clear family resemblance. Five header variants, two different gate chrome styles, and inconsistent filter-pill styling/behaviour across directory, results, roadmap. |
| Technical polish (state, metadata, semantics) | **6.9** | Results tab and roadmap filter are local `useState` only; quiz routes reuse the home `<title>`; changelog entries are not headings; the visible results H1 is the denomination name. |
| Performance | **not scored** | Dev server only; no production LCP/CLS measurements. No jank or layout shift observed in captured states, but that is not a performance verdict. |

### 2.2 By page / surface

| Surface | Score | One-line reason |
|---|---:|---|
| Home | **8.4** | Beautiful hero, credible data card, real roadmap and traditions depth. Microtype and the full-width/`article` rhythm keep a little air out of the top half. |
| Denominations index | **7.6** | Strong editorial directory with useful cards. Three competing filter surfaces and a dense pill row cost points. |
| Denomination detail | **7.6** | Calm, readable record with a nice answer layout. Only one heading on a 32-answer page, repeated "sources coming soon", and a tiny disclosure. |
| Quiz — mode select | **6.9** | Two of three equal-weight cards are dashed, disabled "coming soon" placeholders; the only live path is a white card among them. |
| Quiz — tutorial | **8.2** | Clear, interactive, sample answer with Context; page is readable at 390. |
| Quiz — question & answering | **7.4** | Elegant desktop two-column state; the selected answer is clear. On phone the certainty questions appear ~680px further down, and the toast sits on the last answer. Icon-only text-size controls are tiny. |
| Results — Matches | **7.4** | The closest-match card and ranked list are persuasive; 99.6% vs 100% contradiction and red-for-"match" semantics cost it. |
| Results — Fingerprint | **8.3** | The best data surface in the product: 14 signed rails, glosses, grouped cards, compare search. |
| Results — Compass | **7.9** | Genuinely exploratory and handsome. 230 small dots relying on colour alone and a legend/list that does not reveal itself immediately keep it short of 9+. |
| Results — Labels | **7.6** | Clear grouping and weighting; coloured outlines plus a three-bar certainty mark with no visible legend is visual noise. |
| Results — Share | **7.4** | Strong "three images" concept with consistent buttons. Mobile truncates the three descriptions, and all three buttons share one accessible name. |
| Roadmap | **7.1** | Transparent and honest. Contradictory status vocabulary ("0/61 live" vs "5 started", "LIVE NOW" on Beta) and an 11,783px phone page. |
| Changelog | **6.4** | Attractive entry layout, but 200 entries / 34,596px with no search, filter or month jump; entries are not headings; 796 elements at 10.47px. |
| Admin & mod gates | **5.8** | Plain left-aligned form with developer prose and no product shell on `/admin`, unlike `/mod/feedback`. |
| Admin — overview | **8.0** | Good operator dashboard: stat slab, queue cards with counts, Go-to list. |
| Admin — question list | **7.3** | Dense, functional, sticky columns; duplicate primary actions and a clipped New question button at 390. |
| Admin — question editor | **6.5** | Complete, but 4,424px desktop / 5,501px phone; 12-axis matrix needs horizontal scrolling; 261 controls below 44px; operator copy includes npm commands. |
| Admin — denomination list | **7.4** | Same solid pattern as the question list. |
| Admin — denomination editor | **7.4** | Clean record form; the answer section is very long at 390. |
| Admin — denomination matrix | **7.0** | Useful but scroll-heavy; columns clip at the right with little cue; tiny cell metadata. |
| Mod — feedback queue | **7.6** | Clear queue with counts, notes and triage actions; duplicated summary counts and small status buttons. |
| Desktop experience overall | **8.2** | Confident, current, crafted. |
| Phone experience overall | **7.0** | Layout holds together, but hit areas and two quiz-follow-up issues hurt the most common device. |

The overall 7.8 is a portfolio judgement, not an average of the table (admin screens are eight of
21 rows but far less of the user journey).

---

## 3. What already deserves to be protected

Any "10/10 pass" should not sand these down:

- **The visual language.** Source Serif 4 headings on honeydew paper with navy/cerulean controls and
  thin rules reads as an editorial instrument. The hero cross/compass image, the quote footer and
  the restrained shadows are doing real work.
- **The quiz's core interaction model.** Answer → *How sure are you?* → *How many views are
  acceptable?* is the product's best idea, and the desktop side panel expresses it better than most
  quiz UIs.
- **The result suite.** Sticky closest-match band + 5 tabs (Matches, Fingerprint, Compass, Labels,
  Share) is a real product, not a score screen. Fingerprint and Compass are the showcase surfaces.
- **Honesty as a design feature.** "0/61 live", "EARLY DATA", "Anonymous · nothing you type is
  published", "Built for informed decisions, not persuasion", "This page is a speed bump, not
  authentication" are good copy. Keep the honesty; lose the developer phrasing.
- **Accessibility progress.** Previous audit fixes hold: axe is clean on nearly every page/width,
  skip links and names are in place, the scoring matrix scroll is bounded with sticky
  header/first column, and there are no console errors or page-level overflows in the baseline.
- **Motion restraint.** Reveal animations are gated behind `prefers-reduced-motion: no-preference`
  and only on home; nothing else moves without being asked.

---

## 4. What it needs for a 10 — prioritised

Tier 1 items are the ones a demanding reviewer will find in the first ten minutes; they are
blockers to calling anything 10/10. Tier 2 is where the remaining design quality lives. Tier 3 is
craft and consistency. Each item has an acceptance test so it can become a real task.

Effort: **S** ≈ half a day or less, **M** ≈ 1–2 days, **L** ≈ several days or a slice of its own.

### Tier 1 — blockers

#### B1. Mobile hit areas are still below 44×44 (accessibility) — **M**
Measured at 390px:

- Quiz app header: three "A" text-size buttons are **19–21px wide × 21px tall**; the brand is split
  into two buttons (icon 28×28 + wordmark 96×21); "Main page" is 40×38.
- Results: "Text size" 19×21; status filter pills 27px tall; "What these mean" 27px; star-rating
  buttons 34×34; label filter chips 28px; family accordion rows 31px; "Show all 230 traditions"
  20px tall.
- Directory: "Take the quiz" 107×38; status pills 62–86×30; family chips 33px; 30+ targets under
  44px (axe's target-size rule is not in the AA tag set, so it did not flag these).
- Home: logo link 128×27, hero buttons 42px, "See the full breakdown" 29px, Ko-fi 42px, footer
  links 20px. Roadmap pills 30px, changelog chips 30px.
- Admin: mobile header icon buttons 34×27 and subnav items 31px tall (see B13 for the clipped nav).

**To 10/10:** raise hit areas (padding, pseudo-element growth or `min-height: 2.75rem`), not
necessarily visual size; merge the quiz brand into one link; give the text-size cluster a single
44px group; space adjacent targets. Exclude only inline links inside prose.
**Acceptance:** a scripted pass at 390 shows no interactive control below 44×44 except inline
prose links; no overlapping hit areas; the same check runs at 1440.

#### B2. "Progress saved" toast covers the last answer — **S**
On both widths, after selecting an answer, the fixed bottom-centre toast sits over the last option
row and its Context link (visible in the quiz-answered captures; confirmed it clears itself by
3.75s). Because the toast text is only a confirmation, it need not cover content at all, and
`aria-live="polite"` can announce it. **Acceptance:** no overlap with options, Next, or footer at
390 and 1440 in selected state; still announced; disappears ≤4s or on interaction; does not block
pointer events.

#### B3. On phone, the follow-up questions appear below the entire option list — **M**
After choosing on a 390×844 viewport, "How sure are you?" is at **y = 1523** and "How many views
are acceptable?" at **y = 1688** (page height 2002): ~680px and ~840px below the fold, with no cue,
scroll or announcement. On desktop they appear in a right-hand panel immediately. A phone user can
press Next having never seen them, which silently accepts "Pretty sure" and "1 or a few" defaults.
**To 10/10:** on <lg, put the follow-up block immediately after the selected option (or scroll and
focus it into view, with a polite live announcement), and keep Next below it; consider showing
the defaults in summary on the Next button ("Pretty sure · 1 or a few accepted").
**Acceptance:** on a 390×844 first question, selecting an answer makes at least the first
follow-up question visible without manual scrolling, and the change is announced to assistive
tech. Verified for both a 4-option and a 10-option question.

#### B4. Match scores contradict each other and use red for "good" — **S**
- Band: "Roman Catholic Church (Latin Rite) **99.6%**" vs #01 ring: **100%**. Same value, two
  precisions. Runners-up use two decimals (98.52%, 98.18%).
- The progress bar, ring and list bars are **Punch Red** for the *best* match (tier: 90+ →
  "Near perfect" → `PUNCH[500]` in `frontend/lib/palette.ts` / `_helpers.ts`), while the same red
  means *error* ("1 error"), *destructive* ("Remove"), *reject* ("I reject the question") and the
  hero's "LIVE NOW" badge. In a system where red already means danger, it does not also read as
  "you match this best".
- "NEAR PERFECT MATCH" sits beside a 100% ring.

**To 10/10:** one precision rule across band/card/list (I would use whole percent only on rings
and one decimal in text, or one decimal everywhere with a shared `formatScore()`), make ring and
band use the same rounded value, clarify what the score means (e.g. "match across N answered
questions" and/or a confidence note), and move match-strength to the cool brand ramp (or a
positive green) reserving red for errors and destructive actions. **Acceptance:** all scores in
one view agree; a unit test covers 99.5–99.6% boundary; tier colours do not overlap destructive
colours.

#### B5. Three concrete accessibility defects — **S**
1. `color-contrast` (serious, WCAG AA): the **"Show all 230 traditions"** link on the Matches tab
   uses `text-accent underline decoration-accent/30` in
   `frontend/app/[locale]/christian-denominations/_components/_sections/RunnerUpList.tsx` (~line
   220). On `--color-paper #f1faee`, `--color-accent #457b9d` computes to **≈4.30:1** — below the
   4.5:1 required for its 13px text. Use `--color-ink`/`--color-accent-deep` or make it a larger
   control. Flagged by axe on Matches at 1440 and 390.
2. **Three buttons with the identical accessible name "Download PNG"** on the Share tab (each card
   has one). Prefix with the card name: "Download match summary PNG", etc.
3. **Home mobile roadmap carousel is not keyboard reachable.** Its `ol` has scrollWidth **898** vs
   clientWidth **382**, three 80%-wide cards, and **no tabindex and no role**; axe's
   `scrollable-region-focusable` fires (serious) at 390. Make the region focusable and labelled
   (`tabindex=0`, `role="region"`, `aria-label="Roadmap phases — scroll horizontally"`), or expose
   real prev/next buttons plus position indicator.

**Acceptance:** axe-core returns 0 violations on all reviewed surfaces at 390 and 1440; the
carousel is reachable and arrow-scrollable; the three download buttons have distinct names.

### Tier 2 — design clarity and state

#### B6. Tabs and roadmap filters are lost on refresh and cannot be shared — **M**
- Results: `const [tab, setTab] = useState<ResultsTabId>("matches")` in `_ResultsDashboard.tsx:182`.
  Refreshing resets to Matches; a link cannot open Compass/Labels/Share.
- Roadmap: `const [filter, setFilter] = useState<Filter>("all")` in `_RoadmapExplorer.tsx:127`.
  Filtering matters (61 tasks across 8 phases) and disappears on reload.
- Directory filters already link cleanly (good model to copy).

**To 10/10:** encode results tab, roadmap filter and any compare selection in the query string
(`router.replace` with `scroll: false` is enough), defaulting to the current values; back/forward
restores view. **Acceptance:** reload and browser Back keep the state on all three surfaces; a
copied URL reproduces the exact view.

#### B7. The quiz entry page is mostly placeholder — **M**
At 1440 the three equal cards make Quick (the only live mode) look like one of three options; two
are dashed, muted disabled cards for 60- and 120-question modes. The lede still says "30 to 120
questions" while only 30 exist, and "START HERE" is buried in the 11px caps line. The only live
action is a card, while a large area of the first screen sits empty. Mobile is better (compact
rows) but the same hierarchy problem remains. Add to that: the route reuses the home `<title>`
("TheoCompass | Open Beta — Match Your Beliefs to 230+ Christian Denominations"), so history and
search results do not identify the quiz.

**To 10/10:** make the live Quick mode the dominant single CTA with its length, time and "no
account needed"; demote Standard/Deep to a compact "What's coming" strip with a notify link (or a
small roadmap snippet) instead of full-weight cards; update the lede to "30 questions today, about
30 minutes"; give the route its own title/description. **Acceptance:** at 1440×900 the playable
option is unmistakably primary; no disabled card can be mistaken for clickable; `<title>` contains
the quiz/assessment name; copy no longer promises 120 questions.

#### B8. Results page rhythm and width need one more pass — **S/M**
- The full-page captures show a large dead interval between the ranked list, the stats row
  ("230 TRADITIONS RANKED / 26 BELIEFS IN YOUR PROFILE") and the feedback card — much more air
  than the rest of the page.
- The results column is ~984px centred; the feedback card is `max-w-xl` (~716px). On phone the
  Share tab's three descriptions are clamped to two lines mid-sentence ("Your #1 tradition, the
  runners-up…", "All 14 axes, your position on each…", "Every theological label your…").
- On mobile the #01 card's "/ #1 OF 230" and "· ~1.3B MEMBERS" start new lines with an orphan
  separator.

**To 10/10:** make the lower results page one consistent container (either feedback uses the same
width as the result panel, or it becomes a full-bleed band with generous but even spacing); bring
the stats row and feedback closer; let Share descriptions show fully (or shorten the copy so it
fits two lines at 390); keep separators on the previous line. **Acceptance:** consistent gutters
at 1440 and 390; no primary sentence truncated at 390; screenshot review of full scored page.

#### B9. Changelog is a wall with no navigation aids — **M/L**
200 entries, **34,596px** tall on desktop and 34,579px on mobile; only **6 headings** exist
(H1 + five month H2s: December 2026 — 47 changes; November 2026; May 2026; April 2026; March
2026). Entry titles are bold text, not headings, so heading navigation jumps between months
only. Descriptions are clamped to two lines with an ellipsis even when the detail matters (e.g.
why a fix exists), and there is no search, type filter, or "jump to month". 796 elements render at
**10.47px** on desktop and 10px on mobile.

**To 10/10:** add (a) a sticky month/year jump or a compact "Dec · Nov · May…" index, (b) search
and a type filter (Added / Fixed / Changed) wired to the URL, (c) real `h3` entry titles, (d) an
expand control or full text on focus so descriptions aren't lost, (e) a minimum readable size
(~12px) for metadata, and consider rendering 30 entries with "Load older" rather than all 200 at
once. **Acceptance:** a named change can be found from the top of the page in under 10 seconds;
heading count > 200 (or one per rendered month + entry); no essential text under 11px; default
view no longer 34k px tall.

#### B10. Denomination detail reading structure — **S/M**
A page with 32 answers has **one heading** (the H1). The Core Dogma / Primary / Secondary /
Tertiary bands and the individual question titles are not headings, so a screen-reader user cannot
skip by band. The same page repeats "**Sources coming soon**" in the hero meta and "SOURCES Coming
soon · Suggest a source" inside every one of the 32 answer cards; "SOURCES COMING SOON" is also a
status chip beside real stats. 414 elements are 11.52px. The "Label & description" disclosure is a
13px text trigger, much quieter than the answer it explains. The two feedback entry points (page
"Feedback" + per-answer "Feedback on this answer") are reasonable, but the page one and per-row one
look equally weighted.

**To 10/10:** give bands real `h2`s and question topic/answer labels appropriate headings
(`h3`/`h4`) inside the existing accordions; state source coverage once at page level (and keep the
per-answer "Suggest a source" as a quiet link) rather than repeating "coming soon" 33 times; bump
microcopy; make the disclosure a clear 44px control, ideally with the description available by
default for the top answer. **Acceptance:** heading outline includes band names and question
topics; "Sources coming soon" appears at most once per page (or once per band) and never as a
stat chip; essential metadata ≥11.5–12px.

#### B11. Roadmap vocabulary and phone length — **M**
The page says "IMPLEMENTED LIVE **0/61** · 0% of the plan shipped · **5 started**", then legend:
Not started 56 / In progress 0 / Implemented locally 5 / Implemented live 0. Phase cards say
"Beta Hardening & Quick Wins **5 OF 10 STARTED**", "0/10 LIVE · 0%". Home hero says Beta is
**LIVE NOW**. A reader cannot tell whether "started", "implemented locally", "live" and "shipped"
are the intended user-facing progress model; they read four different meanings for the same task.
On mobile the page is **11,783px** tall, the filter pills wrap across three rows of 30px-tall targets,
and the header buttons are two icon-only arrows (`>_` for Moderate and `←` for
Main page) next to the hamburger — two left/back-style arrows side by side.

**To 10/10:** define one progress model for readers (e.g. "Live" / "Built, not live yet" /
"Not started") and use one phrase for each state everywhere (home, roadmap page, home
milestones); show percentages only where the denominator is obvious; collapse phases not yet
active into compact summary rows or add a sticky phase index so the phone page is navigable; give
the mobile header buttons real text labels (or at least a visible "Menu" affordance) instead of
icon-only glyphs. **Acceptance:** the same task state is named identically in every surface; no
contradictory counts in the header card; a 390px user can reach any phase within two taps or
scroll gestures; the two header arrows are distinguishable without guessing.

#### B12. Directory filtering has three competing interfaces — **M**
The index offers (1) a status pill strip (All 230 / Active 169 / Historic 61), (2) a family
sidebar (desktop) or horizontally scrolling chip row (mobile), and (3) a "Filters" card with
Name, Sort and a button literally called **Filter** (which appears to submit the text/sort form,
not open the panel). All three coexist above the cards with different shapes and colours; each
family and status pill also repeats its count. On mobile the family strip is cut mid-chip at the
right edge with no scroll affordance, and card descriptions are clamped to two lines mid-sentence
("…and…", "…strict…").

**To 10/10:** one filter model: a single search/filter bar with active-filter chips ("Active ×",
"Anglican ×") stacked beneath when set, a "Clear all", and a result count; auto-submit text search
on Enter/change; open a single filter panel for family/sort rather than always showing three
surfaces; let descriptions wrap to a third line (or shorten) instead of showing an ellipsis
mid-word. **Acceptance:** every filter lives in one place, is removable, is reflected in the URL,
and the results summary states the count; no duplicated count badges shown simultaneously; zero
horizontal clipping surprise at 390.

### Tier 3 — craft, consistency, operator experience

#### B13. Admin / moderator surfaces need the same design bar — **M/L**
- **Gate chrome split:** `/admin` gate is a bare page with no site header or footer, main column
  left-aligned at x=228; `/mod/feedback` gate has the full site header (Back / Roadmap / Main
  page). Two gates for the same system, two different shells.
- **Operator copy speaks developer:** "every surface behind it still checks it against the
  worker"; "validated by shared/rules before it is rendered"; "the same rule the CSV export
  enforces"; "Run npm run scoring:export then node scripts/audit_precomputed.js after saving";
  "the schema has no display_order column, so there is no reordering here." The honesty is good;
  the implementation detail is not design. Rewrite as what the operator can do/why.
- **Mobile admin subnav is clipped:** its scrollWidth is 465–466px against a 352px viewport at
  390; the right edge cuts "New question" to a blue sliver (Overview/Questions/Denominations/
  Matrix still fit). No page-level overflow, so axe does not report it.
- **Duplicate primary CTA:** "New question" appears in the top utility row of the subnav, as a
  button above the filters, and again as a Go-to link on Overview.
- **Forms:** question editor is 4,424px desktop / 5,501px phone; 261 controls are under 44px
  there, 532 on the denomination editor, 182–211 on the matrix. The 12-axis scoring matrix works
  (bounded scroll, sticky header/first column) but the option label column wraps to 8px-wide text;
  the top 8 numeric hidden-dimension inputs are tiny. Editor sections have no jump navigation, and
  Save is only at the top (and bottom of the long form).
- **Feedback queue:** summary card counts are repeated verbatim as the filter pill row just
  below; triage buttons are ~28px tall and the mobile header provides no active "Feedback" tab.

**To 10/10:** one shared gate shell (the site header version); operator-language copy reviewed by
someone outside the codebase; at 390 turn the admin subnav into a two-row layout or an overflow
menu so no control is clipped; one primary "New question" position with a secondary "Add from
Go-to" only; add a sticky in-page nav/anchors for Metadata / Hidden dimensions / Options / Scoring
and a sticky save bar (Save + unsaved-change status); raise form control heights to 44px and make
matrix row labels wider (or offer a per-option detail view); in the feedback queue, collapse the
summary into the pills or drop the duplicate counts. **Acceptance:** no clipped control at 390 on
any admin page; one primary CTA per screen; editor sections reachable via jump links; no npm or
schema wording in operator copy; hit-area pass includes admin.

#### B14. Micro-typography, copy and chrome details — **S/M**
- 10–11.5px metadata is systemic, not a one-off: home 139 at 11.52 + 33 at 10.47; detail 414 at
  11.52; roadmap 282 + 62; changelog 796 at 10.47 + 224 at 11.52. The token ladder is deliberate
  (meta 11 / micro 10), but tokens are being used for sentences and statuses the user must read.
  Establish a floor: 12px for any sentence-level or action-bearing text, 11px only for terse
  labels.
- Placeholders use three periods ("Search traditions...", "Search labels...") — use the ellipsis
  character (…) for consistency with the app's typography.
- "Updated 21 Nov 2026" in the home product card does not say what was updated; label it
  ("Question bank updated" or "Data reviewed"). "230+ traditions" in copy vs "230" in lists is
  fine if deliberate; make it consistent where counts sit side by side.
- "What comes next" (hero secondary link) is low-contrast ghost text compared to the primary
  CTA; fine as secondary, but it reads as plain text until hovered. Add a subtle chevron/underline.
- Five header variants exist (site, quiz, roadmap, admin, gates) with different logo constructs,
  button heights and labels; unify the shared masthead scale and make the logo a single link in
  every variant.
- Compass and Labels use colour as a primary encoding (family hues, label-outline colours); the
  three-bar certainty mark and the seven family hues have no key on the tab. Add text/tooltips or
  patterns for colour-blind users and a compact legend for the bars.
- On mobile the #01 card can read "Roman Catholicism (Latin Core) / #1 OF 230" with a leading
  slash, and meta lines with a leading "·". Tidy line breaks.

**Acceptance:** no essential text below 11px at 390; axe clean; screenshots re-checked at 390 and
1440 for orphan separators and truncation; one masthead source of truth for logo sizing.

---

## 5. The 10/10 definition (a release checklist)

A future change should be able to check every line:

- [ ] **axe-core: 0 violations** on every reviewed surface at 390 and 1440 (A/AA + best practice).
- [ ] **Touch targets ≥44×44** on every interactive control at 390, except inline prose links.
- [ ] **No overlay covers content**: toast, cookie bar, sticky header and banners never hide the
      control the user is about to use.
- [ ] **No question's follow-up is invisible** after answering at 390; every change is announced.
- [ ] **State is deep-linkable and reload-safe**: result tab, roadmap filter, directory filters.
- [ ] **Every route has its own title and description**; no route reuses the home title.
- [ ] **One score, one precision, one colour meaning**: band, ring, list and tier badge agree;
      red is destructive/error only.
- [ ] **Status vocabulary is defined once and never contradicts itself** (roadmap/home/admin).
- [ ] **Content hierarchy is real headings**: bands, entries, accordion sections included.
- [ ] **No clipped controls or unexplained ellipses** at 390 or 1440 for primary content.
- [ ] **One gate shell and one masthead system** across public, quiz, roadmap and admin.
- [ ] **Operator copy contains no implementation instructions** (npm, schema, worker, CSV rule).
- [ ] **Admin long forms are navigable**: in-page section jump, sticky save/unsaved state.
- [ ] **The showcase surfaces remain intact**: Fingerprint, Compass, Labels, hero, footer quote.
- [ ] **Production build measured** for LCP/CLS/INP before a performance claim is made.

Suggested build order: **B1 → B2 → B3 → B5 → B4 → B6** (cheap, high certainty, mostly local),
then **B7 → B8 → B9 → B10 → B11 → B12** (content/design decisions needing product input), then
**B13 → B14** (operator UX and polish). B4 should be settled before B8 because the score display
touches the same components.

---

## 6. Evidence index (measured)

**Public routes, axe (axe-core 4.10.2; WCAG 2.0/2.1 A+AA + best practice):**

| Route | Desktop 1440 | Mobile 390 |
|---|---|---|
| `/` | 0 | **1** `scrollable-region-focusable` (ol, roadmap milestones) |
| `/denominations` | 0 | 0 |
| `/denominations/DENOM_007` | 0 | 0 |
| quiz mode select | 0 | 0 |
| quiz tutorial / question / answered | not axe-run | not axe-run |
| results Matches | **1** `color-contrast` (`.decoration-accent\/30`) | **1** same |
| results Fingerprint / Compass / Labels / Share | 0 | 0 |
| `/roadmap` | 0 | 0 |
| `/changelog` | 0 | 0 |
| `/admin` gate | 0 | 0 |
| `/mod/feedback` gate | 0 | 0 |

Admin surfaces (overview, questions, question editor, denominations, denomination editor, matrix,
feedback queue): **0** axe violations at both widths; no page-level horizontal overflow.

**Key measurements:**

| Thing | Value |
|---|---|
| Console errors / horizontal page overflow (public 8 routes, both widths) | 0 / 0 |
| Results H1s | visible matched denomination name; "Your theological alignment results" is sr-only |
| Results match band vs card | 99.6% vs 100% (ring); runners-up 98.52%, 98.18%, … |
| Mobile answered page, future follow-up y | sure 1523; views 1688 (viewport 844, scrollH 2002) |
| Mobile results filter pills / "What these mean" | 27px tall |
| "Text size" buttons | 19–21px square |
| Star rating buttons | 34×34 |
| Label chips | 28px |
| Home mobile carousel | scrollWidth 898, clientWidth 382, no tabindex, no role |
| Changelog | 200 entries; 34,596px desktop; 6 headings; 796 elements at 10.47px; no search/filter |
| Denomination detail | 1 heading on 32 answers; 414 at 11.52px |
| Roadmap | 8,677px desktop / 11,783px mobile; 61 tasks; 0/61 live; 5 locally implemented |
| Question editor | 4,424px desktop / 5,501px phone; 261 controls <44px; 12-axis matrix horizontally scrollable |
| Admin subnav at 390 | scrollWidth 465–466 vs client 352 |
| Results tab state | local `useState` only; roadmap filter local `useState` only |
| Share buttons | 3 × "Download PNG" (same accessible name) |

**Source pointers used:**

- `frontend/lib/palette.ts` — `TIER_STEPS`: 90+ PUNCH[500], 75–89 #1f7a5f, 60–74 CERULEAN[600],
  40–59 #7d5ba6, 0–39 INK.muted; `globals.css` tokens `--color-paper #f1faee`, `--color-ink
  #1d3557`, `--color-accent #457b9d`.
- `frontend/app/[locale]/christian-denominations/_components/_sections/RunnerUpList.tsx` (link
  class ~line 220); `_ResultsDashboard.tsx:182` (tab state); `_QuizController.tsx` (result
  persistence); `frontend/app/[locale]/roadmap/_components/_RoadmapExplorer.tsx:127` (filter state).
- `frontend/app/[locale]/globals.css` ~990–1045 — reveal animations (`animation-timeline: view()`).
- Manual captures under `/tmp/review/shots/` (104 files) and scripts `/tmp/review/{capture,flow,extra,gaps,admin,auditadmin,resultaxe}.mjs`; not committed.

## 7. Completion report

```text
Status: PASS
Result: Full UI design review delivered — 7.8/10 overall; 14 prioritized improvements (5 tier-1 blockers) with acceptance tests for a 10/10.
Changed: docs/audits/2026-12-15-ui-design-review.md (new)
Checks: capture.mjs -> 8 public routes × 2 viewports captured, axe + metrics; flow.mjs desktop/mobile -> exit 0, quiz states + 5 result tabs; auditadmin.mjs -> 7 admin surfaces × 2 viewports, axe 0 / no page overflow; resultaxe.mjs -> Matches contrast ×1 (desktop), Share duplicate names x3; git status -> only this report untracked.
Skipped: screen-reader and physical-device testing (not available); production build/performance metrics (dev server only); automated axe on quiz tutorial/question/answered states (measured manually via DOM instead).
Risk: Scores are informed judgement. Measurements come from the local dev server and seeded local admin data; dev-only "N" overlay and full-page reveal artefacts were excluded from findings.
```

## 8. Implementation log — 16 Dec 2026

The fixes below were implemented after the review and re-checked against the local dev server (390 × 844 and 1440 × 900, Chromium). No production write, deploy or commit was made.

**Delivered and verified**
- **B4 / B8:** Match tiers now use one teal tier-1 colour instead of red for the best match, with one percentage precision; the results shell reserves less trailing space; mobile metadata row separators no longer orphan onto a line.
- **B3 (complete after pass 3):** The mobile question still shows the "Pick an answer, then rate how sure you are below." hint. When a fresh single-select answer reveals the follow-up block on a phone, it is scrolled into view once, receives focus, and announces "Follow-up questions are now available…". Returning to an already-answered question or pressing Back does not jump past it; multi-select waits and keeps the "Rate your certainty" link.
- **B6:** Result tab and roadmap filter state are URL-backed (`?tab=`, `?filter=`), survive reload and work with browser history; directory filters also live entirely in the URL.
- **B7:** The quiz entry is one Quick-card with Start/Resume, time/account facts and a compact "coming next" strip; dedicated page title and description.
- **B9:** Changelog rebuilt as `_ChangelogBrowser`: search, type chips (All/Added/Fixed/Changed), month jump links, month totals from the whole filtered set, 30-entry batches with "Show N older changes", and each change as an `h3`; housekeeping entries are collapsed.
- **B10:** Denomination detail bands and questions are real headings; hero and per-answer "Sources coming soon" placeholders removed; "Label & description" disclosure has a 44px hit area.
- **B11:** Roadmap headline now separates "Live" from "in progress or built, not live yet"; Deep mode was standardised to 120 questions at this point; a product-owner correction on 16 Dec confirmed it is **125** and the copy/data now say 125 (see section 10); milestone state reads "Open beta"; in-page phase links added.
- **B12:** Directory now has one filter form (search, family, status, sort) in one surface, removable active-filter chips, Clear all, a result count, 36-per-page pagination and URL state; mobile chips row removed; short descriptions lengthened to 220 characters at a word boundary.
- **B13 (complete after pass 3):** `/admin` gates share the moderator header; all subnav items wrap at 390 with no clipping or page overflow; one "New question" CTA remains (nav only; hidden on the new-question page); Feedback is a real active nav tab; question/denomination editors have "On this page" jump links and a sticky save/status bar (`EditorSaveBar`) whose top offset follows the measured moderator header height; visible text/number/select/textarea controls are ≥44px; editor checkboxes and mode/filter chips have ≥44px hit areas; matrix row labels and headers are wider; feedback queue duplicate tally is gone; operator copy no longer mentions worker/schema/npm/CSV.
- **B14 (complete after pass 3):** Type floor raised to meta 12px / micro 11px (no body text under 11px at 390 on checked surfaces); ellipses standardised; home fact label reads "App updated"; hero secondary link gets a chevron; labels tab has a bar legend; compass points carry titles; Feedback queue title/count duplication removed; site/quiz/admin mastheads share `BrandMark`; compass family points and legend swatches encode each of the seven groups by shape as well as hue.
- **B11 phone length (pass 3):** Phases after the open Beta phase start collapsed ("Show N tasks", 44px, `aria-expanded`/`aria-controls`); a status filter or moderator session force-opens their rows. Roadmap height at 390×844 drops from ~11,783px to 5,675px with the same content reachable; a phase header's `phase_started_count` now uses `t.rich` for its `num` spans.
- **B5:** Remaining colour-contrast defect on changelog links and duplicate "Download PNG" accessible names are fixed.

**Remaining caveats (not claimed complete)**
- Inline text links and data-dense operator tables intentionally remain below the 44px target; the 44px audit covers primary controls, not every inline link or dense table cell.
- Screen-reader announcements were checked via DOM roles/status text and focus only, not with a physical screen reader; no physical-device pass.

**Checks run after the last edit**
- `npm run typecheck` → exit 0; `npm run lint` → exit 0 with 2 pre-existing exhaustive-deps warnings in `_QuizController.tsx`; `npm run check:tokens` → exit 0, no regressions; `npm run build` → exit 0.
- frontend `npm test` → 123/123 pass; worker `npx vitest run` → 301/301 pass.
- `verify-d.mjs`: changelog default 30 product entries (+10 housekeeping in a closed details), search/type filters work, height ~6.5k vs ~34.6k; directory 36 results, family filter 7, mobile sw=390; axe clean on quiz mode select, directory (desktop/mobile), changelog search, home mobile, admin overview mobile, feedback mobile.
- `verify-e.mjs`: admin gate has header; question list has one New question link; question edit jump anchors (Metadata, Hidden dimensions, Options, Option scoring) all 44px and scroll correctly; denomination editor jump anchors (Record, Answers) work; axe clean on all seven admin surfaces at 390/1440; no page overflow; feedback gate shows shared header.
- `verify-f.mjs`: December changelog header reads "47 CHANGES" while showing first 30; admin subnav lists Feedback with active state on `/mod/feedback`; all admin pages sw=cw at 390.

**Pass 3 verification (after the last edit)**
- frontend `npm test` → exit 0, 123/123 pass; `npm run typecheck` → exit 0; `npm run lint` → exit 0, 2 pre-existing exhaustive-deps warnings in `_QuizController.tsx`; `npm run check:tokens` → exit 0, no regressions; `npm run build` → exit 0.
- worker `npm test` (`theocompass-api`, vitest) → exit 0, 26 files / 301 tests pass.
- `verify-g.mjs`: roadmap at 390 collapses phases after Beta (page height 5,675px, down from ~11,783px); "Show N tasks" toggles are 44px with `aria-expanded`; mobile single-select answer scrolls the follow-up panel into view once (scrollY 0 → 1,227; panel top 351; focus on `#conviction-panel`; status text announced); axe clean on roadmap and home at 390/1440.
- `verify-g2.mjs`: an already-answered question and the bottom Back button do not trigger the jump; multi-select waits for "Choose multiple", does not jump, and shows the "Rate your certainty" link; round-field inputs measure 44px on mobile; after scrolling, the sticky save bar sits flush under the measured moderator header.
- `inspect-groups.mjs`: question editor (138 visible fields / 111 checkbox labels) and denomination editor (375 visible fields / 2 checkboxes) at 390 and 1440: every control meets 44px, zero labels under 44px, no small primary buttons.
- `verify-h.mjs`: 14 routes × 2 viewports (home, directory, denomination detail, quiz entry, roadmap, changelog, admin overview/questions/question/new/denominations/denomination/matrix, feedback queue): axe violations 0, console/page errors 0, no horizontal page overflow. `git diff --check` → exit 0.
- `flow.mjs desktop`: exit 0, all five result tabs (Matches, Fingerprint, Compass, Labels, Share) captured; compass plot and legend swatches render distinct shapes. `console-check.mjs`: roadmap at 390/1440 logs no application errors after the `phase_started_count` `t.rich` fix.

No commit, push or deployment was performed. The audit document and the code changes above are the only workspace changes.

## 9. Pass 4 — independent-review follow-up — 16 Dec 2026

After the independent review of 16 Dec (`docs/audits/2026-12-16-independent-ui-review.md`), the remaining actionable findings were implemented:

- **Review mode (P0):** results "Review answers" opens a read-only, URL-backed (`?review=1`) review path with a 30-question jump grid, the reader's recorded choice, certainty and tolerance, Previous/Next, Back to results, reload and browser history support. A stale review deep link with no saved results falls back to the quiz entry. Verified at 1440 and 390, axe clean.
- **Quiz continuity / polish:** footer navigation is sticky on all viewports, instructions can be skipped in one click, tutorial sample options stack on phones, hint copy says where the follow-up rating lives, the guide shows 4 of 4 steps, question progress announces its position, the footer question navigator is named, language selectors drop English, and exporting/relabeling tabs cannot silently hide a tab on reload. In-memory per-answer error text is announced with `role="alert"`; submit failures scroll/focus the first invalid field.
- **Typography / contrast:** raised type tokens (`meta` 12px, `micro` 11px), AA-safe quiz consent link, AA-safe light cerulean label chips, AA-safe muted history detail summaries.
- **Breakpoints / targets:** rechecked 320-1440 widths; no page-level overflow; language control, result tag chips, feedback filters, footer links and operator inputs/selects measure at least 44px where they are primary controls. Skipped 1px-focusable edge cases remain (inline text links in prose, dense desktop table cells, server-rendered export frame).
- **Results readability:** "Your answers at a glance" summary + confidence count; 230-row list shows 10 rows in "Other close traditions" at a time with "Show all 230 traditions" (no 21k-pixel jump); ExportCard's decorative frame is aria-hidden with a non-heading top name, resolving the duplicate H1 on saved-result pages.
- **Roadmap vocabulary/data:** this pass churned the Deep count from 125 to 120; **that count was wrong and was reverted to 125 the same day** (see section 10). The vocabulary separation (Live vs in progress/built) remains.
- **Accessibility / focus:** skip link and `RouteFocus` main target (`#main-content` tabindex=-1) for client navigation, logical back behaviour for the moderator header, mobile admin nav wraps instead of clipping, 44px error-recovery buttons, history page-size 20, and page titles: mode-select, instructions, question N of M, results, and review. The quiz title is guarded by a `MutationObserver` because Next's metadata boundary re-committed the static title after hydration on restored results.
- **Directory, changelog, admin:** directory filter bar collapses behind a mobile Filters button (first result is visible without scrolling through four fields); card meta separators wrap cleanly; pager renders once; changelog search input and type pills fit 390, period types are included, and "Clear search" appears once; admin question list shows 20 rows per page with a stated range; the denomination matrix renders phone-friendly stacked cards (50 per page) with a "Columns · showing 5 of 30" chooser, while desktop keeps the table with wider headers/cells; the cell editor mounts only in the view that opened it so focus lands in the first select; feedback queue filter survives reload via `?filter=` (default All); analytics consent buttons are 44px and the notice is shorter.
- **Compass on mobile:** chart/list toggle ("View as list" / "View chart"), a 230-tradition name-ordered list with X/Y values and a detail card on selection, a legend disclosure for phones, 12px axis tick labels, and X/Y wording on list rows.

**Checks after the final edits**
- `npx tsc --noEmit` -> exit 0; `npm run lint` -> exit 0, 2 pre-existing exhaustive-deps warnings in `_QuizController.tsx`; `npm run check:tokens` -> exit 0; `npm run build` -> exit 0.
- frontend `npm test` -> exit 0, 124/124 pass (new test for `reviewStarted` / `backToResults`); worker `npm test` -> exit 0, 26 files / 301 tests pass.
- `p0-review.mjs` -> exit 0: review depth 30, `saved:true`, URL `?tab=share&review=1`, reload + deeplink retain review, Back to results restores `?tab=share`, stale deep link falls back to the quiz entry, axe 0 on results/review desktop and mobile.
- `flow.mjs desktop` -> exit 0, all five result tabs captured; `flow3.mjs mobile` -> exit 0 with compass list toggle (230 items, 34 SVG marks after returning to chart, no horizontal overflow).
- `check-next.mjs` / `check-matrix-desktop.mjs`: phone matrix stacked cards (50), column chooser "showing 5 of 30", select focus = SELECT, desktop table intact, no console errors. Feedback `?filter=new` gives 18 rows and survives reload.
- `check-titles.mjs` / `check-tab.mjs` / `check-review-title.mjs`: mode-select, instructions, Question 1/2, results and review titles all correct; invalid tab is normalized away; consent buttons 91x44 and 86x44.
- `capture.mjs` -> 16 captures, all 8 routes x 2 viewports: axe violations blank (0), overflow 0, console errors 0. The old `check-roadmap-copy.mjs` assertion (anchor 120, no 125) is obsolete; see section 10.
- `git diff --check` -> exit 0.

**Known limits after pass 4**
- Inline text links and dense desktop data tables are intentionally not all 44px; phone data-dense exceptions have a working touch alternative (matrix cards) but the outer matrix scroll box still keeps its 70vh max-height on phones.
- No physical screen reader or physical-device pass was performed; announcements are verified through DOM roles/status text and focus, and axe. No commit/push/deploy was made.


## 10. Correction and follow-up — 16 Dec 2026

**Product-owner correction: Deep mode is 125 questions, not 120.** The pass-4 change had taken 125→120 from the independent review's misread of the canonical number. Corrected everywhere:

- `data/roadmap.csv` restored to the HEAD source of truth (125 questions; phases 6 title and task 6.4 history line); `python3 scripts/build_roadmap_json.py` regenerated `data/roadmap.json`; `python3 scripts/generate_roadmap_seed.py` regenerated `theocompass-api/roadmap_seed.sql` (gitignored); local D1 re-seeded with `npm run db:seed-roadmap-local`. The roadmap anchor and phase title now read "Deep Dive Mode (125 Questions)".
- `scripts/extract_strings.py` quiz-entry lede and soon notice changed to 125; `python3 scripts/extract_strings.py` regenerated `data/i18n/strings.csv` and `data/i18n/strings.en.json`; `python3 scripts/extract_strings.py --check` passes (767 strings, 26 groups). The frontend quiz entry (source + messages) already read 125.
- Verified in Chromium: `/roadmap` has "Deep Dive Mode (125 Questions)" and no "120 Questions"; `/christian-denominations` fresh entry has "Deep (125 questions, about two hours)" and no "120 questions".

**Other leftovers implemented in this pass**

- Results page has one `h1` in the DOM: the off-screen export card's top name is now a level-2 heading inside the existing `inert`/`aria-hidden` frame; the visible page title stays `sr-only`.
- Removed dangling `aria-controls` on controls whose target is only mounted while open/active: mobile menu button, results tabs (inactive tabs), runner-up rows, roadmap phase task toggles and the feedback-denomination combobox. Runtime scan on results tabs, roadmap, home and the admin pages now reports no dangling public controls (Recharts' internal combobox inputs excluded).
- Desktop admin Questions list no longer has its own 70vh vertical scroll box: the page scrolls normally, the table's horizontal overflow remains available, and 20 rows per page limit height (page height ~2,327px). The phone denomination matrix still keeps its bounded 70vh scroll (working touch alternative = stacked cards).

**Checks after the correction (16 Dec 2026)**

- `npx tsc --noEmit` -> exit 0; `npm run lint` -> exit 0 (0 errors; the same 2 pre-existing exhaustive-deps warnings in `_QuizController.tsx`); `npm run check:tokens` -> exit 0; `npm test` -> exit 0, 124/124 pass; `npm run build` -> exit 0; `git diff --check` -> exit 0.
- `theocompass-api` `npm test` -> exit 0, 26 files / 301 tests pass.
- `python3 scripts/extract_strings.py --check` -> exit 0.
- Chromium checks (`check-correction2.mjs`, `check-cor3.mjs`): fresh quiz entry shows 125; roadmap shows 125 and phase task `aria-controls` is only present while expanded; results has one h1; no dangling controls on results/home; admin Questions wrapper has `max-height: none`, 20 rows, no inner vertical scroll, no page overflow (1440×900); moderator page loads with no errors.
- Limits unchanged: no physical-device/screen-reader pass, no commit/push/deploy. The application code that renders Deep remains gated ("coming soon"); only the copy/data count was corrected.
