# Scoring boundary diagnostic: uniform-slider misses and random-noise baseline

Diagnostic of TheoCompass's shipped alignment output. The script imports the API-faithful engine from `scripts/calibrate_scoring.mjs` and the shared `calibrateMatchPercentage` helper. Tables report calibrated match percentages; raw pre-calibration values appear only where explicitly labelled. Quick is the production-ready quiz mode; deep is included as a broader diagnostic sequence.

## Scope and method

- **Question counts:** the quick sequence has 30 scored questions; deep has 32 scored questions (quick's 30 plus `GOD_04` and `CHR_13`). The other 93 of deep's 125 rows have no hidden-dimension weights or answer options and are skipped by the engine.
- **Uniform sliders:** `low`/`medium`/`high` force the user's affirmed certainty/tolerance to 20/50/90% of their ranges: C = 0.6 / 1.5 / 2.7 and T = 0.8 / 2.0 / 3.6. Database profiles retain each tradition's native C/T. Ranks use descending 2-dp scores with source index as the deterministic tie-break.
- **Random noise:** 1,000 profiles per mode. Single-pick chooses one option uniformly per scored question, C uniform integer {0,1,2,3}, T uniform integer {0,1,2,3,4}, no silences (the quiz dev "Random answers" recipe). Multi-select (1–3) uses the same C/T draws but chooses k ∈ {1,…,min(3,N)} uniformly and then k distinct options uniformly (the UI multi-select cap). Inactive questions are inert. Each (mode, model) uses an independent deterministic Mulberry32 stream.
- **Seeds:** quick single 20261225, quick multi 20261325, deep single 20261226, deep multi 20261326.

## 1. Uniform-slider misses (deep, 230 profiles)

| Regime | Top-1 | Misses | Baseline misses still missing with drag=0 | Total misses with drag=0 | Misses when both sides use that slider |
|---|---:|---:|---:|---:|---:|
| Low (20%) | 206/230 | 24 | 19/24 | 25 | 2/230 |
| Medium (50%) | 207/230 | 23 | 22/23 | 33 | 2/230 |
| High (90%) | 207/230 | 23 | 18/23 | 29 | 2/230 |

Native C/T self-play is 230/230 top-1. Disabling Schism Drag does **not** repair the misses: it adds failures (total rises to 25 / 33 / 29 for low / medium / high) and leaves most original misses in place (19 / 22 / 18 of 24 / 23 / 23). At most 5 original misses per regime disappear with drag disabled, so drag is a net protective term here rather than the cause.

Split-answer comparison in the miss tables (loser has more / equal / winner has more): low/medium/high = **17 / 5 / 2; 6 / 6 / 11; 11 / 5 / 7**. Thus "single-answer neighbor beats broader multi-select tradition" describes part of the low regime (17/24) but not medium or high, where the winner is at least as broad or broader more often.

When **both** sides are forced to the same slider, only 2/230 miss in every regime — DENOM_036 Chaldean Catholic Church → DENOM_034 Syro-Malabar Church (rank 2, 0.00 pp); DENOM_040 Cistercians / Trappists (Order) → DENOM_038 Benedictines (Order) (rank 3, 0.00 pp); those are 0.00 pp ties resolved by source order, not answer-similarity losses. The same 230 answer profiles therefore recover almost perfectly once user and database share C/T. The uniform-slider misses are an **interaction between applying forced C/T to the user only and the certainty/tolerance mismatch terms** (difference penalty and multiplicative C/T amplitude), modulated by split weighting: not an answer-geometry failure and not expected Schism Drag.

### Low (20%) misses

| Loser | Winner | Loser rank | Gap (pp) | Split-answer Qs (loser : winner) |
|---|---|---:|---:|---:|
| DENOM_032 Roman Catholic Church (Latin Rite) | DENOM_039 Carthusians (Order) | 4 | 1.29 | 4 : 2 |
| DENOM_033 Maronite Church | DENOM_039 Carthusians (Order) | 2 | 0.45 | 3 : 2 |
| DENOM_034 Syro-Malabar Church | DENOM_039 Carthusians (Order) | 6 | 1.87 | 4 : 2 |
| DENOM_035 Ukrainian Greek Catholic Church | DENOM_039 Carthusians (Order) | 4 | 1.30 | 6 : 2 |
| DENOM_036 Chaldean Catholic Church | DENOM_039 Carthusians (Order) | 7 | 2.08 | 6 : 2 |
| DENOM_037 Melkite Greek Catholic Church | DENOM_039 Carthusians (Order) | 3 | 0.74 | 5 : 2 |
| DENOM_038 Benedictines (Order) | DENOM_039 Carthusians (Order) | 2 | 0.90 | 3 : 2 |
| DENOM_040 Cistercians / Trappists (Order) | DENOM_039 Carthusians (Order) | 5 | 1.78 | 3 : 2 |
| DENOM_041 Franciscans (Order) | DENOM_055 Chinese Catholic Patriotic Association | 8 | 2.72 | 7 : 6 |
| DENOM_043 Jesuits (Order) | DENOM_051 Brazilian Catholic Apostolic Church (ICAB) | 2 | 2.15 | 5 : 6 |
| DENOM_056 Catholic Charismatic Renewal | DENOM_055 Chinese Catholic Patriotic Association | 2 | 0.86 | 10 : 6 |
| DENOM_057 Opus Dei | DENOM_051 Brazilian Catholic Apostolic Church (ICAB) | 3 | 2.40 | 6 : 6 |
| DENOM_058 Neocatechumenal Way | DENOM_055 Chinese Catholic Patriotic Association | 2 | 0.78 | 7 : 6 |
| DENOM_061 Folk Catholicism | DENOM_055 Chinese Catholic Patriotic Association | 2 | 0.83 | 3 : 6 |
| DENOM_064 Coptic Orthodox Church | DENOM_065 Syriac Orthodox Church | 2 | 0.12 | 5 : 1 |
| DENOM_071 True Orthodox (Old Calendarists) | DENOM_063 Armenian Apostolic Church | 3 | 0.94 | 4 : 4 |
| DENOM_104 Confessing Church (Bekennende Kirche) | DENOM_097 Gnesio-Lutherans | 2 | 0.38 | 15 : 0 |
| DENOM_111 Free Church of Scotland | DENOM_108 Huguenots | 2 | 0.67 | 2 : 0 |
| DENOM_126 Continuing Anglicanism | DENOM_124 Oxford Movement | 2 | 1.37 | 19 : 8 |
| DENOM_142 American Baptist Churches USA | DENOM_226 Evangelical Covenant Church (ECC) | 2 | 0.57 | 12 : 10 |
| DENOM_147 National Baptist Convention, USA, Inc. | DENOM_149 Naga Baptist Church | 3 | 2.14 | 11 : 11 |
| DENOM_155 Free Methodist Church | DENOM_158 Church of the Nazarene | 2 | 0.29 | 8 : 3 |
| DENOM_162 International Pentecostal Holiness Church (IPHC) | DENOM_178 Church of God with Signs Following | 2 | 0.25 | 0 : 0 |
| DENOM_218 Chinese House Church Movement | DENOM_149 Naga Baptist Church | 2 | 2.25 | 11 : 11 |

### Medium (50%) misses

| Loser | Winner | Loser rank | Gap (pp) | Split-answer Qs (loser : winner) |
|---|---|---:|---:|---:|
| DENOM_032 Roman Catholic Church (Latin Rite) | DENOM_033 Maronite Church | 5 | 1.03 | 4 : 3 |
| DENOM_034 Syro-Malabar Church | DENOM_055 Chinese Catholic Patriotic Association | 3 | 0.22 | 4 : 6 |
| DENOM_035 Ukrainian Greek Catholic Church | DENOM_055 Chinese Catholic Patriotic Association | 3 | 0.33 | 6 : 6 |
| DENOM_036 Chaldean Catholic Church | DENOM_055 Chinese Catholic Patriotic Association | 2 | 0.22 | 6 : 6 |
| DENOM_038 Benedictines (Order) | DENOM_055 Chinese Catholic Patriotic Association | 8 | 1.32 | 3 : 6 |
| DENOM_039 Carthusians (Order) | DENOM_055 Chinese Catholic Patriotic Association | 2 | 0.35 | 2 : 6 |
| DENOM_040 Cistercians / Trappists (Order) | DENOM_055 Chinese Catholic Patriotic Association | 5 | 0.64 | 3 : 6 |
| DENOM_041 Franciscans (Order) | DENOM_055 Chinese Catholic Patriotic Association | 17 | 5.73 | 7 : 6 |
| DENOM_043 Jesuits (Order) | DENOM_051 Brazilian Catholic Apostolic Church (ICAB) | 2 | 1.27 | 5 : 6 |
| DENOM_053 Sedevacantists | DENOM_045 Knights Templar | 2 | 1.62 | 2 : 0 |
| DENOM_056 Catholic Charismatic Renewal | DENOM_055 Chinese Catholic Patriotic Association | 2 | 1.71 | 10 : 6 |
| DENOM_057 Opus Dei | DENOM_055 Chinese Catholic Patriotic Association | 5 | 2.87 | 6 : 6 |
| DENOM_058 Neocatechumenal Way | DENOM_055 Chinese Catholic Patriotic Association | 2 | 1.81 | 7 : 6 |
| DENOM_064 Coptic Orthodox Church | DENOM_065 Syriac Orthodox Church | 2 | 0.06 | 5 : 1 |
| DENOM_071 True Orthodox (Old Calendarists) | DENOM_063 Armenian Apostolic Church | 4 | 2.54 | 4 : 4 |
| DENOM_097 Gnesio-Lutherans | DENOM_104 Confessing Church (Bekennende Kirche) | 2 | 2.20 | 0 : 15 |
| DENOM_101 Old Lutherans | DENOM_104 Confessing Church (Bekennende Kirche) | 2 | 3.82 | 0 : 15 |
| DENOM_103 Wisconsin Evangelical Lutheran Synod (WELS) | DENOM_104 Confessing Church (Bekennende Kirche) | 4 | 3.83 | 0 : 15 |
| DENOM_108 Huguenots | DENOM_104 Confessing Church (Bekennende Kirche) | 2 | 0.43 | 0 : 15 |
| DENOM_148 Independent Fundamental Baptists | DENOM_149 Naga Baptist Church | 2 | 0.08 | 1 : 11 |
| DENOM_158 Church of the Nazarene | DENOM_155 Free Methodist Church | 2 | 0.52 | 3 : 8 |
| DENOM_163 Apostolic Faith Church | DENOM_173 Living Faith Church Worldwide | 2 | 0.14 | 0 : 0 |
| DENOM_218 Chinese House Church Movement | DENOM_149 Naga Baptist Church | 3 | 1.61 | 11 : 11 |

### High (90%) misses

| Loser | Winner | Loser rank | Gap (pp) | Split-answer Qs (loser : winner) |
|---|---|---:|---:|---:|
| DENOM_032 Roman Catholic Church (Latin Rite) | DENOM_033 Maronite Church | 2 | 0.32 | 4 : 3 |
| DENOM_034 Syro-Malabar Church | DENOM_040 Cistercians / Trappists (Order) | 2 | 0.09 | 4 : 3 |
| DENOM_035 Ukrainian Greek Catholic Church | DENOM_037 Melkite Greek Catholic Church | 4 | 0.55 | 6 : 5 |
| DENOM_036 Chaldean Catholic Church | DENOM_040 Cistercians / Trappists (Order) | 7 | 0.68 | 6 : 3 |
| DENOM_038 Benedictines (Order) | DENOM_040 Cistercians / Trappists (Order) | 8 | 1.26 | 3 : 3 |
| DENOM_039 Carthusians (Order) | DENOM_040 Cistercians / Trappists (Order) | 4 | 0.45 | 2 : 3 |
| DENOM_041 Franciscans (Order) | DENOM_061 Folk Catholicism | 17 | 3.78 | 7 : 3 |
| DENOM_055 Chinese Catholic Patriotic Association | DENOM_061 Folk Catholicism | 2 | 0.09 | 6 : 3 |
| DENOM_057 Opus Dei | DENOM_043 Jesuits (Order) | 5 | 1.02 | 6 : 5 |
| DENOM_058 Neocatechumenal Way | DENOM_061 Folk Catholicism | 3 | 0.80 | 7 : 3 |
| DENOM_071 True Orthodox (Old Calendarists) | DENOM_063 Armenian Apostolic Church | 2 | 0.73 | 4 : 4 |
| DENOM_114 Presbyterian Church in America | DENOM_111 Free Church of Scotland | 2 | 0.12 | 7 : 2 |
| DENOM_123 Scottish Episcopal Church | DENOM_121 Church of England | 2 | 0.10 | 9 : 13 |
| DENOM_126 Continuing Anglicanism | DENOM_048 Polish National Catholic Church | 2 | 2.65 | 19 : 0 |
| DENOM_141 Seventh Day Baptists | DENOM_142 American Baptist Churches USA | 3 | 2.04 | 9 : 12 |
| DENOM_149 Naga Baptist Church | DENOM_147 National Baptist Convention, USA, Inc. | 3 | 1.83 | 11 : 11 |
| DENOM_158 Church of the Nazarene | DENOM_155 Free Methodist Church | 2 | 0.83 | 3 : 8 |
| DENOM_163 Apostolic Faith Church | DENOM_162 International Pentecostal Holiness Church (IPHC) | 2 | 0.72 | 0 : 0 |
| DENOM_178 Church of God with Signs Following | DENOM_173 Living Faith Church Worldwide | 2 | 0.00 | 0 : 0 |
| DENOM_199 Christ Community Church (Zion City) | DENOM_147 National Baptist Convention, USA, Inc. | 2 | 0.40 | 1 : 11 |
| DENOM_217 Three-Self Patriotic Movement (TSPM) | DENOM_153 United Methodist Church | 6 | 2.77 | 25 : 3 |
| DENOM_225 Evangelical Free Church of America | DENOM_147 National Baptist Convention, USA, Inc. | 4 | 2.55 | 8 : 11 |
| DENOM_226 Evangelical Covenant Church (ECC) | DENOM_142 American Baptist Churches USA | 2 | 2.92 | 10 : 12 |

## 2. Random-noise baseline (1,000 profiles per mode and model)

### Score distribution: random-noise #1 vs real pairs

| Population | n | Min | p5 | Median | Mean | p95 | Max | SD |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Quick (30 scored Q) · Single-pick noise #1 | 1000 | 38.82 | 44.03 | 50.31 | 50.51 | 57.85 | 65.79 | 4.12 |
| Quick (30 scored Q) · Multi-select (1–3) noise #1 | 1000 | 45.00 | 49.09 | 56.06 | 56.11 | 63.36 | 71.47 | 4.33 |
| Deep (32 scored Q) · Single-pick noise #1 | 1000 | 38.64 | 43.62 | 49.72 | 49.78 | 56.49 | 62.49 | 3.84 |
| Deep (32 scored Q) · Multi-select (1–3) noise #1 | 1000 | 43.27 | 48.65 | 55.20 | 55.34 | 62.64 | 68.65 | 4.18 |
| Quick (30 scored Q) · all real ordered pairs | 52,900 | 8.20 | 22.88 | 42.66 | 45.76 | 79.74 | 100.00 | 17.32 |
| Quick (30 scored Q) · real #1 match per profile | 230 | 94.54 | 97.87 | 99.91 | 99.48 | 100.00 | 100.00 | 0.81 |
| Deep (32 scored Q) · all real ordered pairs | 52,900 | 8.03 | 22.85 | 42.73 | 45.62 | 78.92 | 100.00 | 17.05 |
| Deep (32 scored Q) · real #1 match per profile | 230 | 94.80 | 97.70 | 99.90 | 99.45 | 100.00 | 100.00 | 0.86 |

Before calibration the single-pick noise #1 median was **72.10%** in quick and **71.69%** in deep, above the real all-pairs median (quick 66.65%, deep 66.71%). After the shipped p=2.1 calibration, single-pick noise #1 sits at **50.31%** (quick) and **49.72%** (deep), while real own-profile #1 scores span 97.87–100.00% in quick and 97.70–100.00% in deep. The ranking is unchanged; only the numeric reference scale moves pure noise to approximately 50%.

### Top-1 frequency on random noise

Counts are wins out of 1,000 profiles. Shown: top 15 of deep single-pick plus any other top-15 quick single-pick or named tradition. Full frequency maps are emitted by `--json`.

| Denomination | Quick single | Deep single | Quick multi | Deep multi |
|---|---:|---:|---:|---:|
| DENOM_210 Emerging Church | 146 | 155 | 152 | 125 |
| DENOM_217 Three-Self Patriotic Movement (TSPM) | 108 | 80 | 130 | 116 |
| DENOM_221 Religious Society of Friends (Unprogrammed/Liberal) | 47 | 55 | 57 | 44 |
| DENOM_023 Paulianists (Samosatenes) | 39 | 51 | 44 | 74 |
| DENOM_010 Nicolaitans | 53 | 40 | 38 | 25 |
| DENOM_185 Community of Christ | 27 | 38 | 30 | 25 |
| DENOM_212 Self-Realization Fellowship | 55 | 36 | 43 | 31 |
| DENOM_229 Progressive Christianity | 34 | 36 | 29 | 22 |
| DENOM_120 Unitarian Universalism | 71 | 35 | 51 | 26 |
| DENOM_121 Church of England | 31 | 32 | 24 | 38 |
| DENOM_060 Liberation Theology | 19 | 32 | 20 | 42 |
| DENOM_019 Alogi | 34 | 28 | 28 | 41 |
| DENOM_119 Universalist Church | 22 | 23 | 27 | 40 |
| DENOM_128 The Episcopal Church | 25 | 22 | 20 | 17 |
| DENOM_049 Liberal Catholic Church | 14 | 22 | 14 | 14 |
| DENOM_113 Presbyterian Church (USA) | 22 | 20 | 27 | 19 |
| DENOM_032 Roman Catholic Church (Latin Rite) | 0 | 0 | 0 | 0 |

Distinct winners: quick single 73/230, deep single 81/230, quick multi 77/230, deep multi 80/230. A uniform-random winner would win 1,000/230 ≈ 4.3 times; PCUSA wins 20–27 times, Church of England 24–38, and the Episcopal Church 17–24, while Roman Catholic (Latin Rite) wins 0.

### Feature association: why these winners?

| Mode · selection | r(mean alignment, mean T) | r(mean alignment, mean C) | r(mean alignment, split Qs) | r(mean alignment, centroid distance) |
|---|---:|---:|---:|---:|
| Quick (30 scored Q) · Single-pick | +0.842 | -0.581 | +0.466 | -0.092 |
| Quick (30 scored Q) · Multi-select (1–3) | +0.816 | -0.559 | +0.484 | -0.148 |
| Deep (32 scored Q) · Single-pick | +0.832 | -0.585 | +0.466 | -0.105 |
| Deep (32 scored Q) · Multi-select (1–3) | +0.797 | -0.564 | +0.485 | -0.168 |

For deep single-pick, profiles that ever win average T **1.93** vs 1.31 for never-winners, C **1.87** vs 2.30, and **4.27** vs 1.87 split-answer questions. Their weighted centroid distance is essentially the same (36.55 vs 36.45). Random noise favors forgiving high-tolerance / lower-certainty profiles that cover several answer branches, not profiles located unusually near the option centroid.

## 3. Shipped rank-preserving calibration to put random noise near 50%

The final match percentage is calibrated with the shared power curve (0 and 100 fixed, interior clamped to 0–100):

```text
f(s) = 100 · (clamp(s, 0, 100) / 100)^p,   p = SCORE_CALIBRATION_EXPONENT = 2.1
```

For the raw single-pick noise #1 median `m`, the fitted exponent would be `ln(0.5) / ln(m / 100)` = **2.119** (quick) and **2.083** (deep). The shipped constant uses the rounded shared value `p = 2.1` for every mode and both selection models. The curve is strictly increasing on (0, 100], maps 0 → 0 and 100 → 100, and therefore preserves every strict rank order. It is applied only to final match/family percentages; axis coordinates, certainty/tolerance scores, and question distances remain raw.

| Statistic | Quick raw | Quick calibrated (p = 2.1) | Deep raw | Deep calibrated (p = 2.1) |
|---|---:|---:|---:|---:|
| Single-pick noise #1 min | 63.72 | 38.81 | 63.58 | 38.63 |
| Single-pick noise #1 p5 | 67.67 | 44.04 | 67.36 | 43.61 |
| Single-pick noise #1 median | 72.10 | 50.31 | 71.69 | 49.71 |
| Single-pick noise #1 p95 | 77.05 | 57.84 | 76.19 | 56.49 |
| Single-pick noise #1 max | 81.92 | 65.78 | 79.94 | 62.49 |
| Real all pairs min | 30.39 | 8.20 | 30.09 | 8.03 |
| Real all pairs p5 | 49.54 | 22.88 | 49.51 | 22.85 |
| Real all pairs median | 66.65 | 42.66 | 66.71 | 42.74 |
| Real all pairs p95 | 89.78 | 79.74 | 89.34 | 78.92 |
| Real all pairs max | 100.00 | 100.00 | 100.00 | 100.00 |
| Real own-profile #1 min | 97.36 | 94.54 | 97.49 | 94.80 |
| Real own-profile #1 median | 99.95 | 99.91 | 99.95 | 99.90 |
| Real own-profile #1 max | 100.00 | 100.00 | 100.00 | 100.00 |

The shipped curve puts the single-pick noise #1 medians at **50.31%** (quick) and **49.72%** (deep). Real own-profile matches remain high and all context ranks—identity, LOO, sensitivity, winners—are mathematically unchanged; only the displayed numeric scale is calibrated so that pure noise is the ~50% reference.

## Reproduce

```bash
node scripts/scoring_boundary_diagnostic.mjs --samples 1000 --json
node scripts/scoring_boundary_diagnostic.mjs --no-write
```

