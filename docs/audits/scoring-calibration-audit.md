# Scoring Calibration & Parameter-Sensitivity Audit

Generated: 2026-12-25 17:35:37 (Europe/Paris)  
Repository: `TheoCompass` — branch `docs/data-authoring-rules`  
Data version: `2026.12.25-5ebe3dff`  
Benchmark sequence: `deep` (125 questions, 230 denominations)  
Script: `scripts/calibrate_scoring.mjs`  

> Scope: standalone diagnostic. No production scoring file and no data file is modified by the script. The engine is a parameterised clone of the live user-vs-denomination API path (`theocompass-api/src/calculate-engine.ts` / `split-scores.ts`), including its nested split drag, final-output power calibration (`calibrateMatchPercentage`, `SCORE_CALIBRATION_EXPONENT = 2.1` in `shared/rules/match-calibration.js`), and 2-decimal rounding. It is anchored to the live API's raw engine with embedded reference fixtures and compared, as a separate drift check, with the offline precomputed matrices. All reported values are calibrated percentages on the 0–100 scale unless explicitly marked raw; margins and differences are percentage points (pp). Quick is the production-ready quiz mode; deep is included as an extended diagnostic sequence.

## Verdict at a glance

| # | Benchmark | Primary result | Status |
|---|---|---|---|
| 1 | Self-play identity recovery | Native **230/230**; forced sliders: Low (20%) **206/230**, Medium (50%) **207/230**, High (90%) **207/230** | ATTENTION — native PASS, fixed-C/T regimes fail 24–23 profiles; see §1 |
| 2 | LOO jackknife stability | Worst single question mean \|Δrank\| = **0.11** positions (High (90%)); > 3 positions: **0** question-regime combinations | PASS — no question exceeds 3 positions |
| 3 | Hyperparameter sensitivity | Highest rank leverage: **Certainty weight** (mean \|1 − ρ\| = 1.28e-4, worst ρ = 0.99976) | See leverage table |
| 4 | Score distribution | Range **8.03–100.00**; p10–p90 **26.06–70.86**; median **42.73**; SD **17.05** | PASS — uses a broad range |

## Method & engine alignment

The script loads the same CSVs as the build via `scripts/lib/precomputed-data.js` and builds the same 230 profiles (affirmed → answer vectors; silence → posture with its stored C/T). The similarity physics is unchanged; the multi-answer rule follows the live API rather than the offline export:

```text
d_dim      = |z_A − z_B| (affirmed/affirmed); 50 (one/both silent); 0 (both silent, case 3)
c_amp      = 1 + certaintyWeight × (C_A + C_B) / 6
t_amp      = 0.5 + toleranceCurve × [(((4−T_A)+(4−T_B))×2.5/8) + |T_A−T_B|/8]
d_post     = 5 × (|C_A−C_B| + |T_A−T_B|)
reject     = 10 × silenceFactor × meanSideImportance   (hostile silence case only)
totalDist  = d_dim × c_amp × t_amp + d_post + reject
ceiling    = max(d_dim × 6 + 35, 215)
dimSim     = clamp(0…100, 100 × (1 − totalDist / ceiling))
importance = postureFactor × toleranceFactor × certaintyFactor
questionWeight = (priority/10)^priorityExponent × (importance_user + importance_tradition)/2
F_side     = ((4−T)/4) × (C/3) when that side selected >1 answer, else 0
perSelection_s = drag_k(dim-weighted dimSim)   [k over tradition's stored splits; drag by F_B × schismDrag]
questionSim = drag_s(perSelection_s)           [drag across user selections by F_A × schismDrag]
drag(xs, f) = best − (best − mean) × clamp(f, 0, 1)
raw overall = Σ(questionSim_q × questionWeight_q) / Σ questionWeight_q   (full precision)
displayed matchPercentage = round2(calibrateMatchPercentage(raw overall))
calibrateMatchPercentage(s) = 100 × (clamp(s, 0, 100) / 100)^2.1
```

At default parameters (`{"priorityExponent":3,"certaintyWeight":1,"toleranceCurve":1,"schismDrag":1,"silenceFactor":1}`), 36 raw scores captured from the live TypeScript engine before output calibration match exactly (max |Δ| = 0.0000 pp; 0 mismatches); `calibrateMatchPercentage` is then applied to those final outputs. Because the live API applies drag per user selection, the offline `build_precomputed.js` matrices differ slightly; both paths now use the same calibration helper. This is expected drift, not a parity failure:

| Sequence | Cells compared | Median abs Δ (pp) | Mean abs Δ | p90 abs Δ | Max abs Δ | Cells > 0.1 pp | Cells > 0.5 pp |
|---|---:|---:|---:|---:|---:|---:|---:|
| quick | 52,900 | 0.003 | 0.0138 | 0.021 | 1.779 | 1,892 (3.6%) | 98 (0.2%) |
| standard | 52,900 | 0.003 | 0.0147 | 0.025 | 1.670 | 2,077 (3.9%) | 94 (0.2%) |
| deep | 52,900 | 0.003 | 0.0147 | 0.025 | 1.670 | 2,077 (3.9%) | 94 (0.2%) |

The drift is two effects: 3-dp vs 2-dp rounding produces the 0.003 pp median, and the API's per-selection nested drag (versus the offline builder's single drag by `max(F_A, F_B)`) produces the small tail up to ~1 pp. Benchmarks below use the live API semantics.

Parameter mapping (all perturbations are one-at-a-time multipliers around the shipped value; `priorityExponent` scales the exponent, because a uniform multiplier on every question weight cancels out of the weighted average):

- **Certainty weight** — multiplies every certainty term: the pair amplifier `c_amp` and the per-side certainty factor `1 + C/3` in `importance`.
- **Tolerance curve** — multiplies the tolerance contributions in `t_amp` and the non-constant part of `toleranceImportance(T)` (`1 + k·(tol(T) − 1)`).
- **Schism Drag penalty** — multiplies `F_A` and `F_B` before the API clamps the drag factor to `[0, 1]`; it therefore affects both nested drag stages.
- **Silence factor** — scales the silence mechanics together: neutral distance `50`, hostile rejection penalty `10`, and the apathetic/hostile posture weights `0.20` / `0.75`.
- **Priority multiplier (exponent)** — scales the exponent in `(priority/10)^p`.

## 1. Self-play identity recovery

Each denomination's own answer payload is fed as the live API's user (including nested multi-answer drag) at its native C/T and at the three slider positions; the database keeps each denomination's native C/T. Low/medium/high map to 20/50/90% of the sliders: C = 0.6/1.5/2.7 (range 0–3) and T = 0.8/2.0/3.6 (range 0–4). Silence states keep their production-forced posture. Ranks use descending 2-dp score with database source order as the deterministic tie-break (matching the API's stable sort). The margin is #1 score minus #2 score. A multi-answer profile need not score exactly 100% against itself because its own selections are dragged toward that question's mean; self-rank #1 is the identity test.

| Regime | Rank #1 for self | Distinct top-1 | Margin #1−#2 (min / median / mean, pp) | Self score (min / median, %) | Top-5 same family (incl self) | Top-5 same family (excl self) |
|---|---:|---:|---|---|---:|---:|
| Native (source C/T) | **230/230** (100.0%) | 230/230 | 0.64 / 12.13 / 15.87 | 94.80 / 99.90 | 67.0% | 58.7% |
| Low (20%): C = 0.6, T = 0.8 | **206/230** (89.6%) | 206/230 | 0.09 / 7.05 / 10.21 | 79.97 / 87.77 | 62.6% | 53.4% |
| Medium (50%): C = 1.5, T = 2.0 | **207/230** (90.0%) | 207/230 | 0.02 / 6.48 / 9.18 | 84.44 / 91.38 | 59.8% | 49.9% |
| High (90%): C = 2.7, T = 3.6 | **207/230** (90.0%) | 207/230 | 0.00 / 5.01 / 6.94 | 80.64 / 85.73 | 55.7% | 44.9% |

- **Native identity recovery is 230/230** (all self-rank #1). Forced-slider identity recovery is **not** 100%: low **206/230**, medium **207/230**, high **207/230**. The benchmark therefore falsifies the claim that identity stays rank #1 when the user's stated C/T moves away from the stored profile.
- Low (20%) failures (24): `DENOM_032`→#4, `DENOM_033`→#2, `DENOM_034`→#6, `DENOM_035`→#4, `DENOM_036`→#7, `DENOM_037`→#3, `DENOM_038`→#2, `DENOM_040`→#5, `DENOM_041`→#8, `DENOM_043`→#2, `DENOM_056`→#2, `DENOM_057`→#3, `DENOM_058`→#2, `DENOM_061`→#2, `DENOM_064`→#2, `DENOM_071`→#3, `DENOM_104`→#2, `DENOM_111`→#2, `DENOM_126`→#2, `DENOM_142`→#2, `DENOM_147`→#3, `DENOM_155`→#2, `DENOM_162`→#2, `DENOM_218`→#2. Top-1 taken by: `DENOM_039`×8, `DENOM_055`×4, `DENOM_051`×2, `DENOM_149`×2, `DENOM_065`×1, `DENOM_063`×1, `DENOM_097`×1, `DENOM_108`×1, `DENOM_124`×1, `DENOM_226`×1, `DENOM_158`×1, `DENOM_178`×1.
- Medium (50%) failures (23): `DENOM_032`→#5, `DENOM_034`→#3, `DENOM_035`→#3, `DENOM_036`→#2, `DENOM_038`→#8, `DENOM_039`→#2, `DENOM_040`→#5, `DENOM_041`→#17, `DENOM_043`→#2, `DENOM_053`→#2, `DENOM_056`→#2, `DENOM_057`→#5, `DENOM_058`→#2, `DENOM_064`→#2, `DENOM_071`→#4, `DENOM_097`→#2, `DENOM_101`→#2, `DENOM_103`→#4, `DENOM_108`→#2, `DENOM_148`→#2, `DENOM_158`→#2, `DENOM_163`→#2, `DENOM_218`→#3. Top-1 taken by: `DENOM_055`×10, `DENOM_104`×4, `DENOM_149`×2, `DENOM_033`×1, `DENOM_051`×1, `DENOM_045`×1, `DENOM_065`×1, `DENOM_063`×1, `DENOM_155`×1, `DENOM_173`×1.
- High (90%) failures (23): `DENOM_032`→#2, `DENOM_034`→#2, `DENOM_035`→#4, `DENOM_036`→#7, `DENOM_038`→#8, `DENOM_039`→#4, `DENOM_041`→#17, `DENOM_055`→#2, `DENOM_057`→#5, `DENOM_058`→#3, `DENOM_071`→#2, `DENOM_114`→#2, `DENOM_123`→#2, `DENOM_126`→#2, `DENOM_141`→#3, `DENOM_149`→#3, `DENOM_158`→#2, `DENOM_163`→#2, `DENOM_178`→#2, `DENOM_199`→#2, `DENOM_217`→#6, `DENOM_225`→#4, `DENOM_226`→#2. Top-1 taken by: `DENOM_040`×4, `DENOM_061`×3, `DENOM_147`×3, `DENOM_142`×2, `DENOM_033`×1, `DENOM_037`×1, `DENOM_043`×1, `DENOM_063`×1, `DENOM_111`×1, `DENOM_121`×1, `DENOM_048`×1, `DENOM_155`×1, `DENOM_162`×1, `DENOM_173`×1, `DENOM_153`×1.
- Self-score behaviour: native range **94.80–100.00%** (median 99.90%); forced sliders **79.97–96.62%**. Native self-scores are not all 100% because the API's split drag pulls multi-answer profiles below a perfect match.
- Top-5 family concentration: the nearest neighbours are strongly but not exclusively same-family. Including self, same-family slots are **55.7%–67.0%**; excluding self, **44.9%–58.7%**.

## 2. Leave-one-question-out (LOO) jackknife stability

For every profile, each selected question is removed in turn from the API's weighted average, the profile is re-scored (rounded to 2 dp) and re-ranked against all 230 database profiles, and the rank shift from the full-question baseline is recorded. A negative signed shift means dropping that question improves the profile's rank; a positive shift means it worsens the rank. The table shows the worst single question in each regime; the flag threshold is a question mean absolute shift **> 3 rank positions**.

| Regime | Most volatile question | Mean \|Δrank\| | Mean signed Δrank | Max single-profile \|Δrank\| | Questions > 3 positions |
|---|---|---:|---:|---:|---:|
| Native | `GOD_01` | 0.00 | +0.00 | 0 (`null`) | none |
| Low (20%) | `ESC_02` | 0.07 | +0.06 | 6 (`DENOM_041`) | none |
| Medium (50%) | `CHR_19` | 0.09 | +0.04 | 2 (`DENOM_032`) | none |
| High (90%) | `ESC_02` | 0.11 | +0.10 | 6 (`DENOM_057`) | none |

- **No question breaches the 3-position threshold in any regime.** The full LOO scan covers 4 regime × 125 question × 230 re-rankings; worst mean absolute shift is **0.11** positions.

| Regime | Top-5 most volatile questions (mean \|Δrank\|) |
|---|---|
| Native | `GOD_01` 0.00 · `GOD_02` 0.00 · `GOD_03` 0.00 · `GOD_04` 0.00 · `GOD_05` 0.00 |
| Low (20%) | `ESC_02` 0.07 · `WOR_06` 0.06 · `CHR_19` 0.06 · `WOR_05` 0.06 · `SAL_03` 0.04 |
| Medium (50%) | `CHR_19` 0.09 · `WOR_08` 0.09 · `CHR_13` 0.07 · `WOR_06` 0.07 · `ESC_02` 0.07 |
| High (90%) | `ESC_02` 0.11 · `WOR_08` 0.10 · `WOR_05` 0.09 · `CHR_13` 0.08 · `CHR_19` 0.08 |

The top of this list is the leverage watch-list: these questions individually move average profile rank the most when withheld, so their axis weights or priority values deserve the closest scrutiny if the scoring balance is revised.

## 3. Hyperparameter sensitivity sweep

Each parameter is moved by −20%, −10%, +10% and +20% individually with the other four at their shipped values. The baseline is the native deep matrix (230×230 = 52,900 ordered pairs). Spearman ρ is computed over all pairwise scores using average ranks for ties. **Rank leverage** is defined as the mean of |1 − ρ| across the four perturbations — higher means the ranking is more sensitive to that parameter. The rightmost column gives the worst self-top-1 count seen at any perturbation (out of 230).

| Rank | Parameter (baseline) | ρ at −20% | ρ at −10% | ρ at +10% | ρ at +20% | Rank leverage mean ‖1−ρ‖ | Worst ρ | Mean abs score Δ (pp) | Max abs score Δ (pp) | Self #1 worst |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | **Certainty weight** (1) | 0.99976 | 0.99994 | 0.99995 | 0.99983 | **1.28e-4** | 0.99976 | 2.43 | 5.12 | 230/230 |
| 2 | **Tolerance curve** (1) | 0.99977 | 0.99995 | 0.99996 | 0.99989 | **1.07e-4** | 0.99977 | 4.35 | 8.60 | 230/230 |
| 3 | **Priority multiplier (exponent)** (3) | 0.99996 | 0.99999 | 0.99999 | 0.99996 | **2.64e-5** | 0.99996 | 0.09 | 0.62 | 230/230 |
| 4 | **Silence factor** (1) | 0.99996 | 0.99999 | 0.99999 | 0.99996 | **2.50e-5** | 0.99996 | 0.01 | 2.02 | 230/230 |
| 5 | **Schism Drag penalty** (1) | 0.99998 | 1.00000 | 1.00000 | 0.99998 | **1.15e-5** | 0.99998 | 0.07 | 1.45 | 230/230 |

- **Highest rank leverage: Certainty weight.** Its perturbations produce the largest Spearman loss (mean |1 − ρ| = 1.28e-4; worst ρ = 0.99976), i.e. the rank ordering is most dependent on this knob.
- Full leverage order (most → least): 1. Certainty weight (1.28e-4); 2. Tolerance curve (1.07e-4); 3. Priority multiplier (exponent) (2.64e-5); 4. Silence factor (2.50e-5); 5. Schism Drag penalty (1.15e-5).
- Identity recovery under perturbation: self rank #1 stays **230/230 at every parameter move**.
- All four perturbations of every parameter keep ρ above 0.99: the ordering is locally robust, and the leverage numbers should be read as relative, not as evidence that any knob is unstable.

### Score-range drift under the highest-leverage knob

| Perturbation | Value | Min | p10 | Median | p90 | Max | SD |
|---|---:|---:|---:|---:|---:|---:|---:|
| -20% | 0.800 | 11.85 | 30.35 | 46.35 | 72.64 | 100.00 | 16.09 |
| -10% | 0.900 | 9.84 | 28.16 | 44.53 | 71.76 | 100.00 | 16.58 |
| +10% | 1.100 | 6.40 | 24.05 | 40.95 | 69.98 | 100.00 | 17.49 |
| +20% | 1.200 | 5.20 | 22.13 | 39.25 | 69.09 | 100.00 | 17.90 |

## 4. Score distribution & dynamic range

All 52,900 ordered pairs of the native deep matrix are included. Percentiles use linear interpolation between order statistics; SD is the population standard deviation (divide by N).

| Population | N | Min | p10 | Median | Mean | p90 | Max | SD | IQR | Unique scores |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| All ordered pairs (incl. self) | 52,900 | 8.03 | 26.06 | 42.73 | 45.62 | 70.86 | 100.00 | 17.05 | 23.09 | 7,140 |
| Off-diagonal only (distinct traditions) | 52,670 | 8.03 | 26.04 | 42.62 | 45.39 | 70.29 | 97.97 | 16.71 | 22.95 | — |

| Score band | Pairs | Share |
|---|---:|---:|
| 0–10 | 14 | 0.0% |
| 10–20 | 1,154 | 2.2% |
| 20–30 | 8,340 | 15.8% |
| 30–40 | 13,509 | 25.5% |
| 40–50 | 11,706 | 22.1% |
| 50–60 | 7,874 | 14.9% |
| 60–70 | 4,707 | 8.9% |
| 70–80 | 3,266 | 6.2% |
| 80–90 | 1,755 | 3.3% |
| 90–100 (incl.) | 575 | 1.1% |

- The observed range is **8.03–100.00%**, with a middle 80% (p10–p90) of **26.06–70.86%** and SD **17.05 pp**.
- Share of pairs in the 65–82% band: **10.9%**; below 50%: **65.6%**; below 60%: **80.5%**; at/above 80%: **4.4%**; at/above 90%: **1.1%**.
- The ordered matrix is asymmetric: **2,418 of 26,335** unordered pairs differ by score (M[i][j] ≠ M[j][i]), with max reverse gap **1.05 pp**. This is expected because the API's drag acts on the user side's selections and applies per denom split; reverse directions are therefore reported separately rather than averaged.
- The distribution spans the usable scale rather than clustering in one narrow band, so the percentages separate traditions across a meaningful dynamic range. In practical terms, a 17.05 pp SD around a 42.73 median means typical pair-to-pair differences are large enough to discriminate clearly.

## Reading the numbers / limitations

- The script's native engine is anchored to the live TypeScript engine with 36 captured scores (max mismatch 0.0000 pp). It deliberately models the API, not the offline precomputed builder: the two disagree slightly (median 0.003 pp, max 1.67 pp in deep) because of nested drag and 2-dp rounding. The benchmark regimes are synthetic stress tests, not changes to stored profiles.
- Benchmark 1 changes only the user-side C/T; stored denominations keep their native C/T. Native identity is 230/230 rank #1 (calibrated self-scores 94.80–100.00% because split drag lowers multi-answer self-matches). Forced-slider identity is low 206/230, medium 207/230, high 207/230; see §1 for the misses and their causes.
- Benchmark 2 is single-question deletion at a time; interactions between questions are not explored. A question with high mean |Δrank| is a leverage watch-list candidate, not a proven defect.
- Benchmark 3 is a local one-at-a-time sweep around the shipped defaults. Certainty-weight and tolerance-curve moves are global across both the similarity amplifier and question-importance factors; silence-factor moves scale the whole silence bundle. Spearman ties are average-ranked, and the all-pairs population counts both directions of each unordered pair, so asymmetric pairs contribute two distinct values.
- The shared calibration helper is rank-preserving, so it changes displayed percentages but not any ranking; axis coordinates, certainty/tolerance scores, and internal question distances stay raw. Quick is the production-ready quiz mode; deep and standard remain experimental and are reported only as extended diagnostics.
- These are diagnostic results on the configured CSV dataset; no scoring constants or data rows were changed by the diagnostic.

## Reproduce

```bash
node scripts/calibrate_scoring.mjs --mode deep
```

The script prints this report summary to stdout and rewrites this file; add `--no-write` for a dry run or `--json` for the full metrics object.

Source references: `docs/METHODOLOGY_GUIDE.md`; `scripts/build_precomputed.js`; `shared/rules/scoring.js`; `shared/rules/axis-scores.js`; `theocompass-api/src/calculate-engine.ts`; `theocompass-api/src/calculate.ts`; `theocompass-api/src/split-scores.ts`.

_Generated by `scripts/calibrate_scoring.mjs` from 230 denomination rows and 125 question rows; dataset version `2026.12.25-5ebe3dff`._
