# TheoCompass Quiz — Overview

Two lenses on the same product: what **developers** work with, and what the **quiz taker** actually experiences.

---

## Part 1 — The Developer View

### Repo layout

| Area | What lives there |
|---|---|
| `/data` | Source-of-truth CSVs (questions, hidden dimensions, answer scoring, denominations, quiz sequence, families) |
| `/scripts` | ETL: `build_precomputed.js` (math → `denomination_profiles.json`), `generate_sql_seed.py` (→ `seed.sql`), `evaluate_data_changes.js` (snapshot diffing) |
| `/precomputed` | Generated artifacts (19 MB profiles JSON, mode summary CSV, pairwise matrices, `manifest.json`) |
| `/theocompass-api` | The Cloudflare Worker (`src/index.ts`) + D1/KV config |
| `/frontend` | Next.js 16 / React 19 / Tailwind 4 / Recharts app |
| `/docs` | Developer guide + methodology guide + this overview |

### The workflow developers run

1. Edit CSVs → 2. `node scripts/build_precomputed.js` → 3. `python scripts/generate_sql_seed.py` → 4. `wrangler d1 execute … --seed.sql` + `npm run kv:update-*` → data is live, **no frontend redeploy**.

### What lives in the Worker (`src/index.ts` + `src/index-public-routes.ts` + `src/split-scores.ts`)

- **Endpoints:** `/api/questions?mode=`, `/api/coordinates`, `/api/calculate` (core), `/api/families`, `/api/denominations`, `/api/denominations/families`, `/api/denominations/:id`, `/api/dev/profile?id=DENOM_XXX`, `/api/roadmap`, `/api/roadmap/unlock`, `/api/roadmap/tasks/:id`, `/api/quiz/events`, `/api/stats`, `/api/issue-reports`, `/api/feedback`, `/api/founding-members`, the `/api/admin/*` management routes, and a health check.
- **Perf design:** KV (`denomination_profiles`) + D1 scoring tables are cached in **module-level V8 memory**; warm requests do zero DB I/O. The D1 cache holds the *whole* `answer_scoring` / `hidden_dimensions` / `questions` tables, never a per-request subset, because an isolate serves many users. Custom headers `X-Compute-Time-ms`, `X-D1-Rows-Read`, `X-D1-Query-Time-ms` report the cost of each call.
- **The engine:** per-question weighted Euclidean distance on 12 axes × `certaintyAmp` × `toleranceAmp` + posture penalty, clamped by a distance ceiling → 0–100 % similarity → weighted average → top 10; plus schism drag for split denominational answers, schism drag for **multiple affirmed user options** (`src/split-scores.ts`), silence cases (both affirmed / apathetic / hostile / both silent), the 13th tolerance axis, family averages, and theological labels from `answer_options`.
- **Data scale:** 230 denominations, 125 questions (quick 30 / standard 60 / deep 125).
- **Tests:** `npx vitest run` in `theocompass-api` — 336 tests over 29 spec files, including `test/multiselect.spec.ts`, a real `/api/calculate` fixture (D1 + KV shims) that pins single-selection parity and the multi-select drag.

### Dev-only tools

- Restart modal → open **Access code** → enter the developer code → *Open developer tools* → *Generate Random Answers* or *Test a perfect `DENOM_XXX` profile* (expect 100 %). On a deployment the profile pull needs the Worker's `DEV_TOOLS_CODE` secret.
- `npm run data:sync-local | data:sync-remote`, `npm run dev`, `npm run deploy`.

### Known gaps (current backlog)

- Frontend hard-locks **Quick mode**; the Standard and Deep modes are not selectable yet.
- Standard (60 questions) and Deep (125 questions) are listed as roadmap work in the mode cards.

---

## Part 2 — The Quiz Taker's Experience

A single path: **mode select → tutorial → 30 questions → results dashboard.**

1. **Landing / mode select.** Three hairline cards — ⚡ Quick (30 Qs, ~30 min, "best for first-timers"), 🧭 Standard and 🔬 Deep marked *Coming Soon*. Quick is the raised, accent-bordered card with the accent-washed icon plate and a "Start here" line (or "Resume where you left off" when progress exists); the two unbuilt modes sit on the page ground behind a dashed rule, at full type contrast rather than faded. No card is dimmed, and none carries a coloured left rail.

2. **Four-step tutorial** (`currentView === "instructions"`, steps defined inline in `_QuizController.tsx`; `totalSteps` is derived from `steps.length`).
   - **1 · Choose an answer** — the real `GOD_01` question with three of its real answers, including the quiet inline **Context** link. Selecting a card and opening its context both work; nothing is scored.
   - **2 · Hold more than one** — the same opt-in the question screen carries, on its own copy of the sample: a secondary **Hold more than one?** button above the cards turns them into checkboxes, a `n / 3` counter runs, and **Back to one** collapses the set to its first pick. Nothing is scored.
   - **3 · Say how you hold it** — the real Certainty (0–3) and Tolerance (0–4) sliders, live and locally bound so the reader can try them.
   - **4 · If nothing fits** — the three no-answer doors: *None of the above* in the list, then the neutral **This question doesn't apply to me** and the red **I reject the question** below it. Selecting one fades the other two, the same `quiet` state the question screen uses, and lists no consequence — that explanation waits behind the quiz's help button; all three also acknowledge the click the same way, a one-shot settle that dims and returns the card, because none of them records a position. Pointing at one only lifts it a pixel — the list above is faded by a choice, never by a hover.
   - The step dots are progress only, not navigation. The footer uses the quiz's **Back** / **Next** pattern, with **Back** hidden on the first step and **Next** becoming **Start quiz** on the last; Start stays disabled until the questions load. The early exit is a **Skip tutorial** button that confirms inline.
   - Keyboard shortcuts are `1–4` select/toggle, `Enter` confirm, `N` none of the above. The two fallback cards have no shortcut.

3. **The question screen** (one question at a time):
   - Category badge (color-coded), question number, shimmering progress bar, slide-in animation, and a short interstitial when the topic category changes.
   - **Answers are shuffled** per question; each row ends with a quiet inline **Context** link that reveals a definition without selecting the answer.
   - **One answer unless the reader asks for more.** A secondary **"Hold more than one?"** button above the list opens a short disclaimer — one answer scores sharpest, three is the limit, the mode lapses on the next question — and only then do the rows turn into checkboxes with a `2 / 3` counter. It sits above the rows and stays there whatever else is chosen: pressing it while a silence is active clears the silence. Every affirmed option is scored, so a reader who genuinely holds two of the four positions is not forced to lie; everyone else keeps the simpler single choice. Silence and affirmations are mutually exclusive.
   - **"None of the above"** closes the answer list as its own answer. It is scored as *apathetic* silence internally, but the copy never says so and only this row lights up — the fallback cards have their own state. Keyboard `N` picks this one.
   - **The two fallback cards**: the neutral **This question doesn't apply to me** ("The question is outside your beliefs.") and the red **I reject the question** ("The premise is wrong, not just the options."). They auto-set certainty/tolerance and stay below the answer list. Choosing one hides the sliders and fades the answer list — the rows drop to 80% and keep their own type and plate, hover and keyboard focus restoring each row — so the screen carries one answer; every row stays clickable with its Context link available, because pressing one is how the reader returns — pressing a row, or the same door a second time, clears the fallback and no separate "clear" button is printed. No consequence line is printed under the card: what each door records is reference, and it lives behind the help button. The mechanics are called apathetic and hostile silence in the engine and in §6 of the developer guide.
   - **Certainty slider** and **Tolerance slider** appear only once a real answer is chosen, each with plain-English labels and a severity-colored summary badge. Ticking an extra option leaves them alone; they reset only when the answer set empties. Next sits below them rather than sticking to the bottom of the screen.
   - **Keyboard play:** `1–4` to select (or toggle, in multi-select), `Enter` to confirm, `N` for none of the above. The fallback cards are reachable by Tab.
   - **Auto-save:** every change persists ("Progress saved" toast); refresh or come back later and resume exactly where they stopped; Back restores the previous answer.

4. **Results dashboard:**
   - **#1 hero match** with a tiered badge (Near Perfect Match / Strong Affinity / Significant Overlap…) and a big match %.
   - In Quick mode the hero is the closest **denomination family**, with its best individual tradition called out; "Show Specific Traditions" toggles to individual denominations — with an honest disclaimer about 30-question precision.
   - Ranked **top 10 families / denominations**, expandable into the top 5 members.
   - **Your Theological Fingerprint** — 14 axes grouped into *Theology / Practice / Posture / Conviction* under caps group headings that carry the axis count (`THEOLOGY · 4 AXES`). Each row leads with both pole names at `control`, pushed out to the two ends of the rail they label with both set in ink at the same weight, then the rail — the axis's own sweep, `cerulean-200` at the centre line through `cerulean-400` at 30% and `cerulean-600` at 65% of the half-track to `punch` at each pole, mixed between those four stops rather than cut into bands and drawn only as far as the rod reaches, so a point on the axis is one colour on every row — riding 8px inside a 10px `.groove` slot, with a 16px knob on its end filled and ringed in the exact colour the sweep has at that point — then the axis's own sentence at `meta` as a caption beside its signed score — a two-to-five word gloss used to hang under the leaning pole ("Orthodox" → *creeds are settled authority*) and was dropped, because it restated what opening the row says in full and made a midpoint row a line taller than every other row, since a midpoint row glossed both ends at once — and a chevron is the only open cue, because a **Details** label was previously printed fourteen times. Each axis is held off the next by 16px above and below it plus a `.deck-row` falloff — 6% navy across the top 10px of every row, spent before its first line of type — so two axes never read as one block and the card draws no divider at all; hovering or opening a row tints the whole row `cerulean-100/70` edge to edge, the opened definitions included, which is the rest of what makes a row read as one cluster rather than as fourteen lines of text. One line in the panel header states the scale (`-100` left pole, `+100` right) and that every rail is a spectrum rather than a grade. Opening a row shows both poles as full sentences, your intensity ("leaning **strongly** toward Literal, away from Critical"), and the **Compare against** field, which narrows the 230 denominations as you type (prefix matches first) and then prints the gap in points ("Well Aligned · 12pt"). A summary card above the grid counts the axes aligned, moderate and diverging, and once a tradition is picked every row carries its own one-line verdict ("27 apart · Moderate Divergence"), so the comparison needs no taps at all. On a wide screen the four group cards split into two columns balanced by axis count (seven axes each, from `FINGERPRINT_COLUMNS`), because pairing unequal cards in a grid row left a blank band under the shorter one; below `lg` they stack in the declared order.
   - **2D compass scatter chart**, and a **Theological Label Cloud** (searchable belief labels; every chip is outlined in its topic's colour — the words are written once per group, in the topic view's header, the filter row that keys the hues and the row that opens under a clicked chip — counts its certainty as filled ticks, and names its dogmatic tier where the group heading above does not — while the importance view's tier cards carry their rank twice over, as a margin rail and a weighted `1/5`–`5/5` numeral, and all five are graded in value on one hue — white at `5/5` non-essential, deepest at `1/5` core dogma, so the ground ranks them in the same direction as the rail). The topic view lists every group open and closes one only when the reader closes it. The cloud carries one chip per *affirmed option*, so a 3-tick multi-select answer adds up to three; identical label texts arriving from different questions collapse into one chip, and the chip keyed by the higher certainty wins. The *Belief Labels* PNG prints those same chips and tier cards, with no summarising block above them.
   - **Shareable PNGs:** Download Results / Belief Labels / Fingerprint, plus "Post on r/TheoCompass", a Ko-Fi support link, and **Retake Quiz**.

**Overall impression:** a calm, low-friction, one-question-per-screen flow with heavy hand-holding (tutorial, definitions, save/resume) that ends in a dense but well-structured results page — big visual payoff, one clear call to action (download and share).
