# TheoCompass: Data Methodology & Mathematics Guide

Welcome! If you are a developer, data scientist, or just a curious contributor, this guide explains *how* TheoCompass calculates theological alignment. 

Unlike a simple "Buzzfeed-style" quiz that assigns points to buckets (e.g., +1 to Catholic, +1 to Baptist), TheoCompass uses a highly nuanced, multi-dimensional geometric model.

## 1. The Core Concept: The 12 Hidden Dimensions
Every question in the quiz does not map directly to a denomination. Instead, every answer option maps to coordinates on a 12-dimensional theological grid. 

These axes include:
1. Theological Conservative vs. Liberal
2. Social Conservative vs. Liberal
3. Counter-Modernity vs. Pro-Modernity
4. Supernatural vs. Natural
5. Cultural Separation vs. Cultural Engagement
6. Congregational vs. Hierarchical (church polity)
7. Divine Agency vs. Human Agency
8. Communal vs. Individual
9. Liturgical vs. Spontaneous
10. Sacramental vs. Functional
11. Literal vs. Critical (Hermeneutics)
12. Intellectual vs. Experiential

**Example:**
If a user answers "Water baptism is a means of grace that directly causes new birth," that answer has specific, pre-assigned mathematical values across these dimensions (e.g., highly Sacramental, highly Hierarchical).

## 2. The 3 User Inputs (Per Question)
For every question, the user provides three pieces of data:
1. **The Stance (A):** The actual answer they chose. Since Phase 0.1 the answers are **checkboxes**, so a user may affirm several options at once — the Stance then becomes a *set*. (The wire format keeps `answerId` for the first choice so saved quizzes and older clients still replay unchanged, and adds `answerIds` for the full set.)
2. **Certainty (C):** How confident they are (Scale of 0 to 3).
3. **Tolerance (T):** How strictly they require others to agree (Scale of 0 to 4).

Affirming several options is not free: the engine scores the user's position against the denomination once per affirmed option and then **drags the result toward the mean of those options** (see §5.4). Believing two mutually exclusive things is a weaker identity than believing one, which is exactly why this drag exists.

## 3. The "Silence" Mechanics (Edge Cases)
TheoCompass features unique "Silence" buttons to handle questions the user cannot or will not answer. These bypass the standard C and T sliders:
*   **Apathetic Silence ("I don't know"):** The user skips the question. The system assigns a neutral stance (Dimension score = 50) and forces `Certainty: 0` and `Tolerance: 2`. This creates a soft, moderate mismatch.
*   **Hostile Silence ("I reject the question"):** The user rejects the premise of the question entirely. The system assigns a neutral stance (50) but forces `Certainty: 3` and `Tolerance: 1`. If a denomination strongly affirms this question, the Hostile Silence creates a *massive* mathematical penalty against that denomination.

**"None of the above" is not a fifth answer.** The button at the end of the answer list is the same apathetic silence: it means "none of these positions is mine", which is a statement about the question's relevance, not a competing theology. It shares state with the 🤷 button, and silence and affirmations are mutually exclusive — silencing clears the ticks, and ticking clears the silence.

**Silence never removes the question from the average.** A silenced question still contributes one neutral (50) observation to the weighted average, so silencing everything yields a flat ~50 % against everybody rather than an empty result. The same rule is applied to the legacy `"skipped"` answer id, which resolves to the same neutral slot.

## 4. The Precomputed Denomination Baselines
In the `/data` folder, we have the "Source of Truth" CSVs. We have manually graded over 230 denominations on how they answer the 120 questions, including their historical levels of Certainty and Tolerance. 

Because calculating 230 denominations against 120 questions across 12 dimensions in real-time is too computationally expensive for the edge, we use an **ETL script (`node build_precomputed.js`)**.

**What the Precompute Script Does:**
It takes the raw CSVs and outputs pre-calculated "Scattermap Coordinates" (averaging out each denomination's exact position on the 12-dimensional grid). These are saved in `denomination_mode_summary.csv` and loaded into the database for the frontend to use in charting.

## 5. The Distance Algorithm (The Calculation Engine)
When a user finishes the quiz, we calculate their "distance" from every denomination in the database. 

1.  **Retrieve Positional Scores:** We convert both the User's answer and the Denomination's answer into their 12-dimension coordinates.
2.  **Raw Distance:** We calculate the absolute distance between the user and the denomination on each relevant dimension.
3.  **Apply Posture Amplifiers:** This is the secret sauce. The distance is mathematically multiplied by the *Certainty* and *Tolerance* of both the User and the Denomination. 
    *   *If both are highly certain and highly intolerant, the penalty for disagreeing is massively multiplied.*
    *   *If both are uncertain and highly tolerant, the penalty for disagreeing is minimized.*
4.  **Schism Drag (Split Views).** A tradition can be a "divided house" in two directions, and both drags use the same factor `F = ((4 - T) / 4) * (C / 3)`, where the score becomes `best - (best - mean) * F`:
    *   *Denomination-side:* if a denomination officially holds multiple acceptable views on a topic (e.g., Anglicans on the Eucharist), the algorithm calculates the distance to *all* accepted views, takes the best match, but applies a schism penalty proportional to how certain and intolerant the **denomination** is.
    *   *User-side (multi-select):* if the **user** affirmed several options, the same calculation runs per affirmed option, takes the best of them, and applies a drag proportional to how certain and intolerant the **user** is. A certain, exclusive user who ticks two opposing options ends up exactly on the mean of the two; an uncertain or fully tolerant user keeps their best match untouched. That is the whole point: holding two incompatible positions with conviction is a weaker identity than holding one, but a tolerant reader is allowed to see truth on both sides. The quiz therefore treats this as an exception, not a feature: multi-select is opt-in per question, capped at three options, and the disclaimer tells the reader that a wide selection is read as a spread rather than a position.
5.  **Final Blend:** All questions are weighted by a "Priority Score" and summed together to create a raw 0-100% similarity score.

### 5.1 Final-Output Calibration (p = 2.1)

The raw blended score is mapped to the displayed match percentage with a single monotonic power curve:

```text
calibrateMatchPercentage(s) = 100 × (clamp(s, 0, 100) / 100)^2.1
```

`SCORE_CALIBRATION_EXPONENT = 2.1` and `calibrateMatchPercentage()` live once in `shared/rules/match-calibration.js`; the API, precompute builder, and diagnostics all import that helper. The curve anchors `0 → 0` and `100 → 100`, is strictly increasing on `(0, 100]`, and therefore preserves every full-precision rank order (Spearman ρ = 1.0 across all 230 profiles). Rounding displayed percentages to two decimal places can merge near-equal scores into ties but never reverses their order. It is applied **only** to final match percentage outputs (`matches[].matchPercentage`, `familyMatches` through its member percentages, and `precomputed/pairwise_overall_*.csv`). Axis coordinates, certainty/tolerance scores, per-question similarities, and the per-question detail matrices stay raw.

**Rationale:** before calibration, uniformly random valid answer sets produced a #1 match median of ~72% (single-pick) and ~75–76% (multi-select), compressing unrelated profiles into the same high band as genuinely aligned ones. With `p = 2.1`, the 1,000-profile random-noise #1 median is 50.31% in quick and 49.72% in deep, while all 230 real rank orders and self-play identities are unchanged. See `docs/audits/scoring-boundary-diagnostic.md` and `docs/audits/scoring-calibration-audit.md`.

**Mode scope:** quick is the production-ready mode. Deep and standard are still experimental sequences and are included only for extended diagnostics.

## 6. How the API Uses This
When you build the `POST /api/calculate` endpoint, you will:
1. Receive the user's array of answers, Certainty, and Tolerance values.
2. Fetch the denomination baseline data from the D1 database.
3. Run the distance algorithm outlined above.
4. Return the Top 10 matches sorted by highest percentage.

## 7. The Two Meta-Axes: Tolerance (13th) and Certainty (14th)

The 12 dimensions above describe *what* a tradition believes. Two further axes describe *how firmly* it holds those beliefs. They are "meta-axes": they do not take part in the Euclidean distance calculation, they are reported alongside it.

| Axis | Source value | Scale | Weighting | Range |
| --- | --- | --- | --- | --- |
| Tolerance | `tolerance` (T) | 0-4 | `wT = (1 + C) * (1 + abs(T - 2)^1.5)` | `avg * 25` |
| Certainty | `certainty` (C) | 0-3 | `wC = priorityWeight(question)` | `avg * (100/3)` |

Both are **affirmed-only averages**: silenced answers (apathetic or hostile) are skipped, because they make no epistemic claim. Both fall back to the neutral midpoint `50` when nothing is affirmed.

**Tolerance** is severity-weighted: an answer far from the midpoint of the 0-4 scale counts for more, and it is amplified by how certain the user is. It answers "how open is this tradition to other traditions being valid?"

**Certainty** is priority-weighted: being certain about a high-priority question (e.g. the Trinity) counts for more than being certain about a minor one. It answers "how firmly does this tradition assert its own doctrinal positions?"

Both axes are computed in two places that must stay in agreement:
- Denomination side: `computeToleranceScore` / `computeCertaintyScore` in `scripts/build_precomputed.js`, emitted per mode into `denomination_mode_summary.csv`, then seeded into D1 `denomination_compass_coordinates`.
- User side: the "13th Axis" and "2b. 14th Axis" blocks in `handleCalculate` (`theocompass-api/src/index.ts`).

### Interpretation notes

- **Certainty is left-skewed by construction.** Roughly 70% of the source `_Certainty` cells are "Certain", so the median tradition scores ~89/100 and ~28 traditions pin at exactly 100. This is honest, not a bug: a body that asserts every position with certainty *is* maximally certain. Priority weighting re-ranks the *selectively* certain traditions (it raised the number of distinct values from 62 to ~148) but cannot move a uniformly-Certain tradition off 100.
- **It is not fully independent.** Certainty correlates negatively with all 12 dimensions, most strongly with `Social_Cons_Lib` (r = -0.32) and `Theol_Cons_Lib` (r = -0.26). That is ~90% independent variance with a real directional tendency: progressive traditions report less doctrinal certainty. Do not describe the axis as unrelated to the others.
- **Meta-axes are excluded from "Distinctive Views" and denomination trait tags** (`getDistinctiveAxes` / `getTraitTags`). Because they sit near an extreme for almost everyone, including them would crowd out genuinely distinctive traits such as "Liturgical" or "Congregational".
- **Certainty renders inverted.** Every other axis stores its affirmative pole as a LOW numeric value (e.g. Orthodox = 16, Sacramental = 4), which the fingerprint draws on the RIGHT. Certainty is the opposite: `100 = maximally certain`. To keep "Certain" on the right — and the dot with it — the entry carries `invert: true` in `AXIS_LABELS`, which flips the dot position and pole highlighting in the renderers. The API and D1 values keep their natural meaning (`certainty_score` 100 = certain).
