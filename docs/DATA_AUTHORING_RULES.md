# TheoCompass — Data Authoring Rules

Reference for authoring and reviewing TheoCompass admin data: questions and
answer options, hidden-dimension scoring, answer-option axis scoring,
denominations, denomination answers, and sources. The future authoring and
validation plugin is built against this file.

**Order of work.** Review and correct every piece of data in **quick** mode
first; standard and deep come after.

**Status.** These are the agreed rules. Where the current code does not yet
implement a rule, it is listed under [Implementation requirements](#implementation-requirements)
at the end. This document is the source of truth; the code follows it.

---

## Checklists: review vs generate

Every request is for **one question or one denomination and one stage**,
always in this order: (1) the question's answers, descriptions and labels,
(2) that question's hidden-dimension scoring **together with its answer
scoring**, (3) one denomination's data. Stage 2 is always one combined pass:
the per-option answer scoring matrix and the question-level hidden weights
are tied together and are never reviewed or generated separately.

Requests may be grouped into a **parallel batch** of up to 4 independent
entities of the same stage (e.g. four questions' hidden scoring, or disjoint
denomination slices). Each entity is generated/reviewed in its own worker
context from its own rows and the same pinned rules version; workers must not
see sibling outputs. The resulting checklists are merged into a paginated
review view for the reviewer: whole entity checklists share a page while they
fit under the dsh-ui node cap, and at most 4 checklists may await the
reviewer's decision at once. Applying stays serial: one entity at a time,
after the reviewer implements its items.

Each request is either **review** or **generate**:

- **review** — check the existing data against these rules. The checklist
  lists **every piece of data in scope**, nothing omitted: one item per piece.
  A piece that already passes is a `keep` item (value = current value, and a
  short rationale such as "fits: 8 words, plain, accurate"; sources
  optional). A piece that should change is a `change` item with
  current → proposed, rationale and sources.
- **generate** — write every piece of data in scope freshly. The checklist
  lists **every piece**, each a `change` item with value, rationale and
  sources. There is no "keep as is" shortcut and no suggestion cap.

There is no cap on the number of checklist items: completeness beats brevity.

Every item — `keep` or `change` — also carries a **review-attention score**
(`score`, an integer 0–10; higher = look closer). It tells the reviewer what
can be skimmed and what deserves a careful read:

| Score | What it means | Reviewer can |
| --- | --- | --- |
| 0–3 | routine, mechanical, unambiguous | skim and accept |
| 4–6 | a judgement call or a wording tweak | quickly check |
| 7–10 | consequential, contested, long or source-sensitive | read closely and decide |

Score the **piece of data**, not how confident the assistant is: a `keep`
that is obviously right scores low, a `change` that alters meaning or rests
on a contested source scores high. Every item needs a score; a checklist
without scores is rejected.

Items scored **0–3 are skimmable and are never shown as checklist cards**:
the renderer places them in one plain list (no Implement / Not implement
control, no comment box) and they count as `Implement` unless the overall
note asks for a closer look or a different decision. Only items scored 4–10
are rendered as review cards.

**Every rationale is at most 50 words.** Say compactly what was checked and
why the value is right or changed; put the detail in the value's evidence and
keep the "Why" to one tight sentence or two. Longer rationales are rejected
when the checklist is saved.

Every item — `keep` or `change` — gets the reviewer's decision:

| Decision | on a `change` item | on a `keep` item |
| --- | --- | --- |
| **Implement** | write the proposed value | keep the current value as it is (nothing is written) |
| **Not implement** | do not write it; the reviewer wants something different | the reviewer wants a different value |
| **Undecided** | nothing yet | nothing yet |

In-scope pieces per stage: **question content** = the question wording plus
each option's answer text, description and label; **hidden-dimension
scoring + answer scoring** = **12 checklist items, one per dimension**, each
carrying that dimension's hidden-dimension weight (0–100 or `N/A`, with
current → proposed values) **together with** its answer-scoring list (every
option's 0–100 score or `N/A`, with current → proposed values); **denomination data** =
the denomination's profile fields plus every answer row (answer text or
option choice, certainty, tolerance). Denomination data may be requested as
a slice: `metadata` (profile only), `quick` (quick-mode questions),
`standard-extra` (standard minus quick), `deep-extra` (deep minus standard
and quick), or `all` (everything).

Each item also has an optional reviewer **comment**: the reviewer can add a
specific note to any item (and an overall note to the checklist) without
changing its decision. Comments and decisions travel with the item.

---

## 1. Question content rules

| Field | Rule | Length |
| --- | --- | --- |
| Question wording (`questions.full_text`) | Clear and simple. Fits every answer. Answerable by any Christian tradition without knowing one's denomination. Not double-barrelled, not leading. | — |
| Answer wording (`answer_options.answer_text`) | Clear and simple, one very short sentence, accurate, no technical words. Answers the question. | ≤ 15 words; **< 10 preferred** |
| Description (`answer_options.description`) | Clear and simple, one or a few sentences, accurate, no technical words. Describes the stance and gives the essential details about the answer. | ≤ 35 words; **20–30 ideal** |
| Label (`answer_options.theological_label`) | Specific to the answer, accurate. Technical words are encouraged here — this is the only field where they belong. | ≤ 4 words; **1–2 preferred** |

- Go beyond the preferred range only when it adds essential information or
  significant accuracy. The cap is still a cap.
- **Options.** No fixed number (there is no upper limit; typically 4–12; the
  validator's minimum of 2 stays). Options must be mutually exclusive and must
  cover every Christian position the question can evoke. One sentence per
  option, same grammatical form, consistent capitalisation and punctuation.
- **Technical word.** A theological word that is not commonly used in the
  Bible (e.g. *sacrament*, *trinity*, *exegesis*). A theological word used
  frequently in the Bible is not a technical word for this rule (e.g. *faith*,
  *justification*). Technical words are banned in question wording, answers
  and descriptions, and encouraged in labels.

## 2. Hidden dimensions and scoring

### 2.1 The twelve dimensions and the direction of the scale

**Direction of the raw score (verified against the quiz):**

- **Raw score `100` = LEFT pole (first-listed pole).**
- **Raw score `0` = RIGHT pole (second-listed pole, the historically affirmative one).**
- The quiz renders a non-inverted axis as `pct = 100 - score`
  (`axisPosition()` in `frontend/app/[locale]/christian-denominations/_helpers.ts`);
  only the computed `certainty` axis sets `invert`. So a high raw value is the
  left-hand pole. Confirmed on current data: `GOD_01_A01` (Trinitarianism)
  scores `0` on `theol_cons_lib` while `GOD_01_A09` (Symbolic Trinitarianism)
  scores `100`; the Roman Catholic Church has `theol_cons_lib_avg ≈ 15.8` and
  `sacram_funct_avg ≈ 1.9`.
- Prose lists the poles left → right; the numbers run the other way. When a
  rule says "0–100", always read it with this direction.

| # | Key (D1 `hidden_dimensions` / `answer_scoring` column) | 100 = LEFT pole (first-listed) | 0 = RIGHT pole (second-listed) |
| --- | --- | --- | --- |
| 1 | `theol_cons_lib` | **Progressive** — Scripture is read alongside modern scholarship and experience, and doctrine may be revised in light of them. | **Orthodox** — Scripture and the historic creeds are received as settled authority; doctrine is preserved, not rewritten. |
| 2 | `social_cons_lib` | **Liberal** — Ethics centre on justice, inclusion, and personal autonomy. | **Conservative** — Ethics centre on traditional sexual and family norms, treated as binding teaching. |
| 3 | `counter_pro_modern` | **Accommodating** — The church should restate its faith in contemporary culture's language and forms, adapting to today's cultural assumptions. | **Counter-Cultural** — The church should stand against secular culture's assumptions rather than adapt to them. |
| 4 | `super_nat` | **Naturalistic** — God works through ordinary natural processes; miracle accounts are read as symbol or history. | **Supernatural** — Miracles, healing, and spiritual forces are expected to be active today. |
| 5 | `cult_sep_eng` | **Engaged** — Christians should work inside political and social institutions to shape them. | **Separatist** — Christians should keep their distance from worldly institutions, politics included. |
| 6 | `cleric_egal` | **Congregational** — Final authority sits with the congregation or the individual believer. | **Hierarchical** — Authority flows through an ordered chain of bishops or elders. |
| 7 | `div_hum_agency` | **Human Agency** — Grace can be resisted; the person's response decides whether salvation takes effect. | **Divine Sovereignty** — God's choice is decisive; salvation is God's work from start to finish. |
| 8 | `commun_indiv` | **Individualist** — Faith is primarily the individual's own relationship with God. | **Communitarian** — Faith is lived in a covenant community that shapes the believer. |
| 9 | `liturg_spont` | **Spontaneous** — Worship is informal and led in the moment, with little fixed order. | **Liturgical** — Worship follows a fixed historic order, set prayers, and a calendar. |
| 10 | `sacram_funct` | **Functional/Symbolic** — Baptism and Communion are signs of a grace received elsewhere. | **Sacramental** — Baptism and Communion convey the grace they signify. |
| 11 | `literal_crit` | **Critical** — Scripture is read with attention to genre, historical setting, and its human authors. | **Literal** — Scripture's factual claims are read as plainly true as written. |
| 12 | `intellect_exper` | **Experiential** — God is known primarily through experience, feeling, and encounter. | **Intellectual** — God is known primarily through doctrine, study, and reasoned teaching. |

Short names used for the same axes in prose: 1 Theology, 2 Society, 3 Culture,
4 Worldview, 5 Politics, 6 Polity, 7 Salvation, 8 Focus, 9 Worship,
10 Sacraments, 11 Scripture, 12 Practice.

**The culture axis is judged against today's culture.** On `counter_pro_modern`,
score the option's stance toward *contemporary* culture. Resisting an ancient or
biblical-era culture's norms (for example, appealing to equality against the
first-century social order) does not make an option Counter-Cultural: an option
that rejects the historical culture while adopting the assumptions of today's
culture is Accommodating. Counter-Cultural means standing against the
contemporary secular culture's assumptions.

The two meta-axes on the fingerprint — **Tolerance** (13th) and **Certainty**
(14th) — are computed from the per-answer certainty and tolerance labels
(§3.2). They are not authored per answer option and are not part of the
0–100 option scoring.

### 2.2 Option scoring (`answer_scoring`)

- **Every answer option is mapped on every axis the question keeps**: a value
  from `0` to `100` (the two poles, §2.1).
- `0` and `100` are reserved for options that genuinely sit at those poles.
  Do not stretch a moderate set of options to the extremes.
- **The distance between two options on an axis is proportionate to their
  stance divergence on that dimension alone.** Each axis is scored
  independently: two options being close on one axis says nothing about their
  distance on another axis.
- **Check the order, then every gap.** Option list order is not axis order:
  compare the options pairwise and confirm each one's rank matches its stance
  — an option closer to the LEFT pole must score higher (100 = LEFT, 0 = RIGHT
  in §2.1). Then sort the options by score and check every adjacent gap: its
  size must match the real step between those two options. Convenient even
  spacing, everything squeezed into a safe middle band, or a list that merely
  "looks reasonable" is not validation. Each number must be the closest honest
  position the axis supports; if the evidence only supports a rough range,
  narrow it or do not approve it.
- **Score the option's operative claim, not its label or tone.** Read each
  option's full description and score what it says the act, church, or God
  actually does. A short label or traditional-sounding wording does not raise
  or lower a score on its own. For example, "Baptism does not save; it pictures
  new birth and seals God's promise" can be less supernatural and more symbolic
  than "Baptism is when a repentant believer receives God's forgiveness,"
  because the description says the sign can stand apart from the grace it
  shows.
- **`N/A` is "this axis does not apply to this option". `0` is a real pole
  position.** On an axis the question drops, the option cells are `N/A` — never
  `0`. Never use `0` as the marker for "not applicable".
- **Ties are allowed when they are genuine.** Two options that hold the same
  stance on an axis get the same value; options that are merely close get close
  but distinct values, and uncertainty about an exact value is resolved by
  choosing the closest defensible number — never by tying. A tie is evidence of
  equal stance, not a substitute for the order and gap check above.
- A question whose answer options all score the same on an axis does not
  discriminate on that axis; the axis is dropped (§2.3). Any other tie pattern
  keeps the axis with a reduced hidden weight (§2.3).

### 2.3 Question-level hidden-dimension relevance (`hidden_dimensions`)

The question-level score is the **relevance weight** of the axis for the
question: how strongly and cleanly the axis distinguishes that question's
answer options. It is not a position, has no direction, and must be determined
only from the answer options' scores — not from the question's topic, its
importance, or an outside judgement about the axis.

The engine has no numeric threshold: any positive numeric score counts. The
discipline is therefore the author's: **the less clearly the axis discriminates,
the lower the weight must be — weak discrimination is expressed by a low
positive weight, not automatically by dropping the axis.** A dropped axis is
stored as `N/A` (empty), never `0`; `0` itself is never a valid hidden weight
and is never used for "not applicable" in `hidden_dimensions`.

**Ties (allowed; priced once in the base weight):**

- A tie is legitimate only when the tied options genuinely hold the same stance
  on that axis. State which options are tied and why they are equal; uncertainty
  is never a reason to tie, and tying more options than the evidence supports
  lowers the weight further, not less.
- **All options tied** on an axis → **drop** the axis (`N/A`): there is no
  discrimination left to preserve.
- **Any other tie pattern keeps the axis.** Set the hidden weight directly to
  the base weight you judge **once** from the distinct values that remain and
  their spread (separation of levels, range, gaps). There is no second tie
  penalty, formula or proportional discount: the number you judge is the
  final hidden weight.
- Ties lower the weight only through that single judgement: they leave fewer
  distinct levels, a narrower effective spread, or collapsed anchors. For
  example, a 10-option list with two 2-way ties has 8 distinct levels rather
  than 10, so its base must reflect that reduced resolution; it does not then
  receive an extra percentage cut. A tie never earns extra weight.
- Record the tie groups and why the base reflects the remaining distinct
  levels and spread in the rationale. If the judged base is 0, drop the axis
  (`N/A`) instead.
- **Any positive weight below 50 is a valid weak signal.** Keep it at that
  positive value when a real, defensible distinction remains; drop the axis to
  `N/A` only when no defensible discrimination is left. The engine counts
  every weight above 0.

**Relevance guidance (judgement bands, not an engine threshold):**

| Relevance | Meaning | Action |
| --- | --- | --- |
| 90–100 | Axis fully and cleanly explains the question: options spread widely across the scale, at least three clearly separated levels, every option's position well motivated. | Keep. |
| 70–89 | Axis clearly discriminates, but is less central or covers a somewhat narrower band. | Keep. |
| 50–69 | Weak discrimination: smaller spread or fewer meaningful levels. | Keep if a real distinction remains. 50 is not a pass mark. |
| Below 50 | Weak but real discrimination: limited spread or many tied options leaving few levels. | Keep at a low positive weight only when a real, defensible distinction remains; otherwise drop (`N/A`). |
| no defensible discrimination / all options same | — | Drop (`N/A`). |

- The rating is about discrimination, not about how "important" the axis is in
  general.
- **A secondary but real axis is kept at a lower weight, not dropped.** An
  axis does not have to be the question's main driver to be kept: if it
  explains part of the option structure, even partially or imperfectly, keep it
  at a positive weight that reflects that weaker discrimination. Do not drop an
  axis merely because another axis discriminates more strongly or because the
  fit is imperfect. Use ties only where options genuinely hold the same stance
  on that axis; never use a tie for uncertainty.
- **Check the value itself, not just the verdict.** Read the actual number
  against the option-scoring list: its spread, the number of separated levels,
  and the tie groups. A weight is never accepted because it falls
  in a plausible or "decent" band — 70, 85 or 95 must each be earned by the
  discrimination that number describes, and must be the closest honest value on
  the scale. Judge the base weight once from the distinct values that remain;
  that judged number is the final hidden weight. State the tie groups and why
  the remaining levels and spread justify the base in the rationale. The guidance
  bands above are a reading aid, not a pass mark. If the option scores change,
  re-derive the weight from the new scores. If the evidence only supports a
  rough range, narrow it until the number is defensible or drop the axis.
- The hidden-dimension score is never taken from the question's topic alone;
  it is read off the option scoring (§2.2). A question whose options spread on
  an axis without that spread meaning anything theologically has not earned a
  hidden score.

**Coverage (current state):** hidden dimensions are authored only for the
quick set. In the committed master there are 32 hidden-dimension rows: all 30
quick questions plus `CHR_13` and `GOD_04`. Standard and deep have no hidden
rows yet because that data has not been built; **absence of a hidden-dimension
row outside quick is intended and must not be reported as an error.** Only the
quick set is in scope for hidden-dimension scoring until further notice.

### 2.4 Answer scoring and hidden scoring are always one review

**Rule:** the per-option answer scoring matrix (§2.2) and the question-level
hidden-dimension weights (§2.3) are two views of the same judgement and are
always reviewed or generated **together in the second stage**
(`question-hidden`). Never present hidden weights without the answer scoring
they are derived from, and never review answer scoring as part of the
question-content stage.

- The checklist for `question-hidden` carries **12 items, one per dimension**
  (`axis:<AxisKey>`). Each item's value is `{hidden, scoring}`: the
  question-level hidden-dimension weight and that axis's answer-scoring list
  (every answer option with its current and proposed score). The checklist
  card shows the dimension weight and the full answer-scoring table for that
  axis together, so the reviewer sees the weight next to the list it is
  derived from and makes one Implement / Not implement decision for the pair.
  Never split an axis into separate weight and answer-scoring items.
- Each axis item's rationale covers both halves: it explains why those option
  positions follow on that axis, and must state the order check and the
  reasoning for each adjacent gap, and it explains the
  discrimination read off that list — its spread, distinct levels and, when
  relevant, the tie groups and why the base reflects the reduced resolution —
  and why the exact weight is justified. "Looks like a good spread" or "sits in a decent band" is never a
  sufficient rationale.
- An axis the question drops is `N/A` in `hidden_dimensions` **and** in every
  option cell of that axis's scoring list — never `0` (§2.2). Applying a review
  that drops an axis therefore changes both pieces together.

## 3. Denomination rules

The answers are what a denomination actually **holds**; what it merely
**tolerates** belongs in the tolerance field (§3.2).

### 3.1 Denomination profile

- **Family** — must be one of the existing 47 families. A family is a
  historical lineage or recognised stream (a common founding movement, schism,
  council or revival), not an answer-profile cluster and not a communion label.
  Pick the family the tradition descends from, even after it has left the
  parent communion (Old Believers stay in the Orthodox stream, SSPX in the
  Roman Catholic stream). Families may contain internal divergence. Do not
  create, rename or merge families without source evidence and reviewer
  approval; never derive a family from statistical clustering.
- **Founded date** (`founded_year`) — if the founding date is unclear or there
  is no consensus, a range or multiple dates is allowed. Canonical forms:
  `c. 1534`, `1534–1540`, `1054; 1204`.
- **Description** — clear and short; the essential information about the
  tradition; avoid stereotypes. Same length rule as an answer description:
  ≤ 35 words, 20–30 ideal.
- **Region of origin** (`region_origin`) — a few words only, 1–4 words.
- **Estimated members** (`est_members_global`) — only for active
  denominations; may be a **range** so it stays as accurate as possible.
- **Active** (`is_active`) — whether the denomination is active today.
- **Fixed for now:** `category_code`, `priority_score`, `include_quick`,
  `include_standard`, `include_deep` and the `display_order_*` fields stay as
  they are while the 125 existing questions remain unchanged. Do not edit
  them during the quick-data review.

### 3.2 Answers, certainty, tolerance, silence, splits

**Answer.** What stance does the denomination hold for this specific question.

- **Single answer** — select the one answer option the denomination holds, and
  set certainty and tolerance.
- **Split view** — if the denomination actually holds several stances at once
  (different answers to the same question held by different wings or rites of
  the same body), select several answer options. Multiple answers are allowed
  for a denomination with no cap (the quiz's user-side cap of 3 does not apply).
  A split is legitimate only where the body genuinely holds or permits both
  views at once — mere toleration of another view is recorded through
  tolerance, not by selecting it. Every split must carry evidence.
- **Permitted vs tolerated** — a *permitted* (approved) view is fully orthodox
  and safe to hold; it is treated the same way as a held view and is selected
  in the answer option set. A *tolerated* view is borderline, defective, or
  only temporarily allowed to avoid greater harm; it is not considered held
  and is not selected. The row's tolerance field records how far the body
  accepts other options.
- **Review audit** — every answered row in a post-generation review reply
  carries a fifth `audit` element: `dispositions` for every option of the
  question (`held`, `permitted`, `tolerated`, `excluded`, `not_plausible`, each
  with a short reason; permitted/tolerated/excluded need a source) and `basis`
  authority notes for every selected option (held or permitted). The options
  disposed `held` or `permitted` must equal the selected option set exactly.
  This keeps the reasons for permitting or rejecting alternatives visible in
  the review report instead of storing only the final option set. Silent rows
  use `audit: null`. Run
  `node plugins/theocompass-authoring/scripts/review-batch.mjs quick-audit
  [--ids ...] [--json] [--strict]` for a read-only list of single-option
  weak-evidence rows and same-family split conflicts.
- **Unanswered / incomplete** — answer blank *and* certainty and tolerance both
  blank means the data has not been completed yet. It is not a silence.
- **Absent row** — no `denomination_answers` record for an in-scope question is
  likewise incomplete data, never a stance and never a silence. The earlier
  workflow stored apathetic silence by omitting the row; those gaps must be
  fixed, not preserved. Authoring and the post-generation review may fill
  (edit) an absent row: as a stance with its sources, or as an explicit
  silence row with its certainty/tolerance pair and the source that explains
  why.
- **Silence** — answer blank, certainty and tolerance filled. Follow the
  methodology (Step 1, Cases 1 and 2). Two forms only:
  - **Apathetic silence** ("the question does not apply") — certainty `Not Sure`
    (C = 0) and tolerance `Discerning` (T = 2).
  - **Hostile silence** ("the denomination rejects the premise of the
    question") — certainty `Certain` (C = 3) and tolerance `Opposed` (T = 1).
  - Any other certainty/tolerance pairing on a blank answer is invalid.
  - **A silence must be explained with sources.** Record at least one citable
    source on the silence row's answer items (`answer:<QID>:answer_text` or
    `answer:<QID>:option_ids`) that documents why the tradition is silent on
    this question. A silence without such a source is an error
    (`authoring_silence_uncited`), just like an uncited answer.
    A silence is always an explicit row; omitting the row is not a silence.
  - An answered row always carries all three: answer + certainty + tolerance.
  - **Silence is never a neutral default.** It is a positive judgement that the most
    probable stance *is* silence (the question does not apply, or the tradition rejects
    its premise), not a placeholder for missing evidence. "No attestation found" alone
    is not a reason for silence. A midpoint is not neutral: it scores 50 — far from
    denominations at the poles and close to centrist bodies — so recording silence for
    an unknown row silently biases every comparison. Prefer the most probable stance
    (§3.3 Inference).

**Certainty** — how certain it is that the denomination holds this stance.
This is confidence that the denomination actually holds the stance (official
teaching vs. widespread practice), **not** confidence about the sources.

| Label (stored) | Value | Meaning |
| --- | --- | --- |
| `Not Sure` | 0 | — |
| `Leaning` | 1 | — |
| `Pretty Sure` | 2 | — |
| `Certain` | 3 | — |

**Tolerance** — how many other views are acceptable. "Other views" means the
other answer options to this same question, not other questions or other
denominations. Same scale as the quiz:

| Label (stored) | Value | Quiz wording shown to users | Meaning |
| --- | --- | --- | --- |
| `Salvation issue` | 0 | None Valid | No other option is valid; this is required for the Christian faith. |
| `Opposed` | 1 | None Valid for Fellowship | No other option is valid for church fellowship; some alternatives are still Christian. |
| `Discerning` | 2 | One or a Few Valid | One or a few other options are valid, but require theological discernment. |
| `Charitable` | 3 | Most Valid | Most other options are valid, representing faithful in-house debate. |
| `Extremely Accepting` | 4 | All Valid | Every other option is valid; this is purely personal preference. |

One certainty and one tolerance are stored per (denomination, question); in a
split they are shared by all the selected options and are not split per option.

**Worked distinction — SAC_02 (baptism): read the claim, not the family.**
This question is a frequent source of misclassification because several bodies
use the same vocabulary. Decide from the operative wording of the cited text,
not from the tradition's name.

- **A01 Baptismal Regeneration** — the rite itself is said to give new birth,
  wash away sin, forgive sins or bring eternal life. Example: the Bohemian
  Confession (1575), art. 14: the "washing of regeneration" "brings ... the
  forgiveness of sins and eternal life."
- **A02 Modern Reformed Sacramentalism** — baptism pictures new birth and seals
  the covenant promise, but the sign can stand apart from the grace it shows;
  the text denies that baptism saves and leaves the giving of grace to the
  Spirit's own time. A congregational or denominational teaching page that
  says "does not itself save" while using "sign and seal" language supports
  this option, not A07.
- **A06 Ordinance of Remission** — the rite has no power in itself, but God has
  appointed it as the act in which a repentant believer receives forgiveness.
  This differs from A01 (efficacy in the washing) and A07 (the Spirit saving
  the elect through the sign).
- **A07 Classical Reformed Sacramentalism** — sign and grace belong together;
  the grace promised is really exhibited and conferred, and the Spirit uses
  the sign to save the elect. Classic examples: WCF 28.5–28.6; Belgic
  Confession 34; Heidelberg Catechism 69–74; Second Helvetic Confession 20;
  Savoy Declaration 29. The Arminian Confession (1621), 23.3, also fits here
  because it ties the sign to being "purged within by the blood and Spirit of
  Christ" — the label "Reformed" is not the test.
- **"Sign and seal" and "washing of regeneration" are shared vocabulary.**
  Neither phrase alone selects an option. For A02 vs A07 ask whether the sign
  can stand apart from the grace; for A01 vs A06/A07 ask whether the washing
  itself produces the effect or whether God/Spirit does so through the sign.
- **Do not split from family expectation.** A split needs evidence that the
  same body actually holds or permits both views (see the split rule above),
  not merely the existence of the other view in its wider tradition.

### 3.3 Sources, inference, and independent certainty

- **Citations belong to the answer.** Every answered row must be cited: attach
  at least one citable source to the answer's items
  (`answer:<QID>:answer_text` or `answer:<QID>:option_ids`). A citable source is
  a written source with an `http(s)` URL, or an inferred basis flagged
  `inferred: true` with its title. The answer's sources cover the answer text
  and its selected options together. A rule-document title without a URL is a
  working note, not a citation, and does not satisfy this rule. **A silence row
  must be cited too:** the same answer items carry at least one citable source
  explaining why the tradition is silent (a blank answer with no source is
  `authoring_silence_uncited`).
- **Certainty and tolerance are not cited separately.** They are judgments
  about the answer (how firmly the denomination holds it, how far it accepts
  other views) and share the evidence recorded on the answer. Never attach
  `sources` to `answer:<QID>:certainty` or `answer:<QID>:tolerance`; stored
  citations for a denomination answer use only the `answer` field.
- **Every answer needs an evidence basis.** This records how we know the
  answer, not how important the belief is; certainty is judged separately
  (below). Prefer an official denominational document when stating what the
  body officially teaches; use outside scholarship for historical claims and
  matters the body itself does not address.
- **Official denominational document** (`primary`) — confession, catechism,
  constitution, minutes, official website. It states the body's own position,
  not an independent verdict on it.
- **Settled scholarship** (`strong_secondary`) — independent scholarship in
  broad agreement on the point.
- **Credible outside source** (`secondary`) — surveys, reference works,
  reporting, and scholarship. These can validate a stance where they agree;
  where scholarship or surveys disagree, the answer is "debated" and the
  source is recorded as **Contested scholarship** (`contested`).
- **No limit on the number of sources**: add every reliable source, most
  directly relevant first.
- **Choosing the basis.** For what the body officially teaches, an official
  document is the direct basis. Otherwise seek settled scholarship, then a
  credible outside source (reference work, survey, reporting). If none
  supports a stance, infer the most probable stance from the denomination's
  context: family, founding setting, accepted authorities, practices and what
  it explicitly rejects. Attach an inferred
  citation (`{title, inferred: true}`) whose title is a **specific
  explanation of why** the stance is inferred: a concise complete sentence
  (10–25 words) naming the concrete belief, practice, authority or rejection of this
  body and how it yields this stance — e.g. "Historians reconstruct their
  general afterlife framework from their strict adherence to Second Temple
  Judaism and their rejection of Pauline theology…". A bare citation list,
  "inferred from context", "no attestation" or "silence inferred" is not an
  explanation. Set certainty by how strongly the context supports the
  inference: `Not Sure`, `Leaning`, `Pretty Sure` or `Certain` — an inference
  can warrant `Certain` when the contextual case is that strong. Always check
  that the inference is probably a real fact rather than a stereotype; never
  record a stereotype. **Silence and inference are
  different things:** a silence leaves the answer blank; an inferred stance
  selects an option and is never labelled a silence.
  **Inference does not fix certainty or importance.** Rate certainty by how
  strongly the context supports the stance, and tolerance by how essential
  the stance is to the body. An inferred answer still carries a tolerance,
  and it may range across the entire importance spectrum according to the
  most probable stance: from `Extremely Accepting` (non-essential) through
  `Charitable` and `Discerning` to `Opposed` and `Salvation issue` (core
  dogma). Do not default inferred rows to one tier.
  **A probable inferred stance at low certainty is always better than a neutral
  stance.** A midpoint is not neutral: 50 diverges from denominations at the
  poles and converges to denominations at 50, which is not always true. A
  silence remains an allowed outcome — the most probable stance may itself be
  silence (§3.2), and it still needs a source/justification explaining why —
  but never use silence, a blank row or a midpoint as a fallback for missing
  evidence. Never treat an answer as neutral.
- **Inferred flag** — every inferred stance must be flagged so the reviewer
  can filter it. This requires a new `is_inferred` column on `source_refs`
  (inference with no written source: a provenance row whose citation text is
  the explanation of why the stance was inferred, URL empty, `is_inferred = 1`). See
  [Implementation requirements](#implementation-requirements).

**Evidence basis is not certainty or importance.** Certainty is how firmly the
denomination holds the answer; evidence basis records how we know it. They are
independent axes and neither constrains the other:

- `source_strength` — displayed as **Evidence basis**; stored codes are
  `primary`, `strong_secondary`, `secondary`, `contested` or `inferred` — is
  stored per citation in `source_refs.source_strength` (migration
  `0014_source_refs_strength.sql`) and shown separately in source lists.
  Display names are **Official document**, **Settled scholarship**,
  **Credible outside source**, **Contested scholarship**, and **Inferred
  basis (no written source)**. Written sources saved without a value default
  to `secondary`; an inferred basis is always `inferred`.
- An inferred stance can be `Certain` when the contextual case is that strong;
  rate the inference itself from `Not Sure` to `Certain` (`Not Sure` for a thin
  inference, `Leaning` for a reasonable contextual one, `Pretty Sure` for a
  strong one, `Certain` only when the context genuinely warrants it). A primary
  source does not automatically make a stance `Certain`, and a secondary or
  inferred source never caps it.
- Certainty and tolerance carry no citations of their own; citations belong to
  the answer (§3.3). Every answer and every silence still needs citable
  evidence. Silences follow the same independence: a hostile silence
  (`Certain` + `Opposed`) needs a citable explanation, not a particular source
  class; an apathetic silence (`Not Sure` + `Discerning`) follows the same
  evidence rule.

**Enforcement (v2, revised 2026-12-24).** The former `authoring_certainty_cap`
error rule is removed: the plugin no longer caps or raises certainty from
evidence basis. The basis is validated as metadata, and
`authoring_certainty_inferred_attention` is a non-blocking warning shown when
an answer with only inferred citations states `Certain`, so reviewers can check
it without rejecting it. Legacy citations without a recorded strength are not
judged against certainty.

---

## 4. What the plugin should enforce

Automatic checks the future plugin is expected to make, directly from this
document:

1. Word counts: answers ≤ 15 (warn above the preferred < 10), descriptions
   ≤ 35 (warn above 30), labels ≤ 4. Exceptions require essential information
   or significant accuracy — reviewer judgement.
2. Option count ≥ 2 (existing validator rule); no upper cap.
3. Technical-word check in question/answers/descriptions (list-based/flagging
   help; the label is exempt).
4. Hidden-dimension scores: numeric 0–100 or `N/A`; `0` is flagged as invalid
   for hidden dimensions; dropped axes are `N/A`; N/A option cells wherever the
   axis is dropped.
5. Tie detection on a question's option scores: all options tied → drop the
   axis (`N/A`); any other tie pattern → keep the axis, with the hidden weight
   set to the single base value judged once from the distinct values and spread
   that remain. There is no separate tie discount or formula; ties lower the
   weight only through fewer distinct levels and reduced spread. Any positive
   weight counts, including values below 50.
6. Option scoring: numbers 0–100 or N/A; N/A is not 0.
7. Hidden-stage completeness: a `question-hidden` checklist lists all 12
   axis items (`axis:<AxisKey>`), each with the hidden weight plus the
   answer-scoring list covering every option once (0–100 or N/A); applying
   refuses while any of the 12 axis targets is missing, and a dropped axis is
   `N/A` in both its scoring list and its hidden weight.
8. Silence: blank answer requires certainty+tolerance equal to exactly one of
   the two pairs (`Not Sure` + `Discerning`, or `Certain` + `Opposed`); an
   answered row requires all three fields.
9. Split: multiple answers allowed; a single certainty/tolerance per
   (denomination, question); evidence required.
10. Citations: every answered denomination row AND every silence row (blank
    answer with a valid silence pair) must carry at least one citable source on
    its answer items (`authoring_answer_uncited` / `authoring_silence_uncited`);
    for a silence the source explains why the tradition is silent. Certainty
    and tolerance are not cited separately, and sources attached to
    `answer:<QID>:certainty` or `answer:<QID>:tolerance` are rejected
    (`authoring_answer_label_cited`). Question-content option items are not
    covered by this rule.
11. Certainty and evidence basis are independent. No certainty cap or
    source-class rule may reject an answer. `source_strength` is validated as
    metadata; `Certain` with inferred-only evidence is a non-blocking review
    warning, never an error. Hostile silence (`Certain` + `Opposed`) and
    apathetic silence (`Not Sure` + `Discerning`) both require citable evidence
    but no particular source class.
12. Denominations: family must be an existing family; founded-year format;
    region 1–4 words; members only for active denominations; description
    length.
13. Checklist completeness: review and generate checklists list every in-scope
    piece (keep items included) with rationale and, for changes, sources;
    applying refuses to write if a target is missing.

Reviewer judgement stays for: clarity/simplicity of wording, whether options
are mutually exclusive and exhaustive, whether an inference is a fact rather
than a stereotype, and the relevance rating itself.

---

## Implementation requirements

Code/data changes this rulebook implies. Until they land, the rules describe
the target state and the plugin must not assume the engine already behaves
this way.

1. **Hidden-dimension threshold — engines done.** The Worker
   (`theocompass-api/src/index.ts`) and the precompute
   (`scripts/build_precomputed.js`) now count any weight above 0 and skip
   `N/A`/NULL (and 0). `N/A` should still load as `null` rather than `0`
   (item 2). The external `Methodology v2.0 simplified.docx` references
   (`> 50` at Steps 2, 7, III.3, IV) still need updating when that document
   is next edited.
2. **Clean up hidden-dimension data** after the threshold is gone: the
   committed master has 164 zero cells and 4 values in 1–49 (all four in
   `CHR_01`: `social_cons_lib` 30, `div_hum_agency` 20, `literal_crit` 20,
   `intellect_exper` 40); each is reviewed and becomes `N/A` unless it has a
   clear rationale. N/A must load as `null`, not `0` (precompute currently does
   `Number(value) || 0`).
3. **Silence storage and plumbing — done (local D1 backfilled).** The admin
   save/import handlers keep a blank-answer row whose labels form a canonical
   silence pair (and its sources); `validateDenomination` accepts only
   (Not Sure + Discerning) or (Certain + Opposed) for a blank answer;
   `scripts/generate_sql_seed.py` seeds those rows into `denomination_answers`
   (no selection rows); `scripts/build_precomputed.js` writes a silence entry
   (posture apathetic or hostile, carrying the stored C/T); the Worker honours
   the stored posture and C/T instead of forcing answer-less denominations to
   apathetic C=0/T=2. The admin editor offers a first-class silence choice.
   The 37 valid committed legacy judgement-only cells were backfilled; the 2
   (Certain + Salvation issue) cells are flagged as invalid, not invented.
4. **`source_refs.is_inferred`** column plus admin/API/export support, so
   inferred provenance can be flagged and filtered.
    **Citations attach to the answer items of answers and silences — enforced.** `denomination_answers`
   citations accept `field_name = 'answer'` only (admin API rejects
   `certainty`/`tolerance`); the plugin stores sources from
   `answer_text`/`option_ids` items only; checklist save and apply reject an
   answered row without a citable source and any source on a
   `certainty`/`tolerance` item; the public payload exposes
   `sources.answer` only.
5. **`est_members_global` as a range**: D1, the admin API (`numberOrNull`
   today) and the editor currently accept a single number only; support a
   range so the rule in §3.1 can be entered.
6. **Already correct, no change needed**: the 0–100 direction in the quiz
   (`axisPosition`, `invert` only on certainty); tolerance/certainty label sets
   and their mappings; the hidden-dimensions coverage (quick only for now).

---

## Appendix — quick data snapshot (for orientation)

From `data/TheoCompass (v2.0) - Hidden Dimensions.csv` (32 rows × 12 axes):

- 216 cells in 51–100
- 164 cells exactly 0
- 4 cells in 1–49
- 0 cells exactly 50
- 30 of 32 questions have at least one 0; none has all twelve at 0
