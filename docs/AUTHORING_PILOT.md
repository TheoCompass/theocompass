# Authoring v2 — pilot report (quick scope, 2026-12-22)

Status: **pilot run on 5 denominations (quick scope) applied to local D1 on
2026-12-22**; exports regenerated. The changes are not committed yet. One wide
quick-scope pilot for the other 225 denominations has not been run.

## 1. Baseline recorded before v2 (from local authoring session logs)

| Metric | Baseline |
|---|---|
| Authoring sessions | 88 |
| Model steps | 7,038 (~80/session) |
| Output tokens | 7,111,981 (~80.8K/session) |
| Total tokens (input+cache+output) | 943,713,666 |
| Tool calls | 7,278 (bash 4,829) |
| `tc_authoring_*` calls | 724 |
| Review files / items | 63 / 1,175 |
| Cards (score 7–10) | 169 (14.4%) |
| Save checklists (avg ~33.9 KB) | 116 reviews; sparse-JSON bench says 77.2% smaller emitted payload |

Per completed review that averages ~112.9K output tokens and ~15.0M total tokens
(943.7M / 63 — includes non-review sessions, so an order-of-magnitude figure).

## 2. Scale of the remaining work (230 denominations)

- 230 denominations: 169 active, 61 inactive; 7,260 answer rows (6,806 on quick
  questions, 454 on non-quick); 30 quick / 60 standard / 125 deep questions.
- 230 quick-scope review targets ≈ 1,610 profile + 4 × 6,806 = **28,834 items**;
  all-scope ≈ 30,650 items.
- Only **32 answered rows** have any citation today (97 refs, all on DENOM_001);
  the save gate `authoring_answer_uncited` blocks every other denomination's
  checklist until its answers are cited. That gate is the immediate bottleneck.
- Linear extrapolation of the old per-review cost over 230 quick reviews would be
  ~26M output tokens and ~3.5B total tokens before retries — the reason v2 exists.

## 3. What v2 already changes (committed in 5b2a1c1, 663e6eb)

- Sparse checklist protocol (only cards + changed targets; unchanged material
  reconstructed server-side) — 77.2% smaller emitted payload in the bench.
- Real deterministic gates: certainty caps from source strength, answer/option
  consistency, split evidence, family outliers, contradictory duplicates.
- `source_refs.source_strength` (migration 0014) + admin UI badges/selects;
  `is_inferred` capped at Leaning.
- Bulk source-ref POST/DELETE endpoints; evidence packs start from official
  primary sources instead of ad-hoc searches.
- Explicit scope only: quick (30 Q) / standard (30 Q) / deep (65 Q = 125);
  asking when the user did not name one.
- Gold fixtures + accuracy scorer, blind verifier packet + scorer, pilot
  metrics window.

## 4. Blind verification of DENOM_001 (first real run, 27 cards)

| Run | Packet | Verdict | Agreement |
|---|---|---|---|
| v1 | evidence only on answer_text/option_ids items; certainty/tolerance had empty evidence and no cap | 13 implement, 14 not_implement | 48.1% |
| v2 | co-cited evidence + `certainty_cap` attached to certainty/tolerance items; cap-aware instructions | 25 implement, 2 not_implement | **92.6%** |

- v1 overrides were all calibration items: 11 certainty + 1 tolerance were
  rejected as "no evidence cited for the change". This exposed a packet defect,
  not a data defect: the verifier could not see the answer's sources (they sat on
  other items) nor the §3.3 cap. Fixed in `verifier-packet.mjs` (+ tests, docs):
  certainty/tolerance items now carry the answer's co-cited evidence (all review
  items, deduplicated) and `certainty_cap`; legacy citations get `strength` from
  local D1 by citation text. All 11 certainty caps resolved to `Pretty Sure`
  (because all 97 local refs still hold the migration default `secondary`).
- v2 overrides: the two CHR_19 items — `answer:CHR_19:answer_text` concatenates
  two opposite options and `answer:CHR_19:option_ids` selects A01 ("Never") +
  A03 (separation allowed). **Correction (2026-12-22):** a split whose options
  oppose each other is not automatically a bad answer. Under §3.2 several
  options, including opposite ones, are legitimate when the body genuinely
  teaches both views at once (e.g. different wings or rites) and the cited
  sources support the selection. The v2 verifier prompt wrongly told the
  verifier to reject every contradictory pair; it has been corrected. The
  CHR_19 selections therefore need an evidence-based judgment (does the SBC
  genuinely teach both at once, and is the joined `answer_text` clear), not
  automatic repair. The 92.6% agreement is measured against the recorded
  decisions, not a verdict on this question.
- Caveat: these verdicts are AI-agent verdicts from fresh sessions given only the
  packet; the user's required spot-checks are still pending, and override handling
  is manual (root reviewer reads each override).

## 5. Evidence packs — pilot cohort (quick scope, 30 questions each)

| ID | Denomination | Rows with ≥1 verified official source | Pure TODO | Main official sources |
|---|---|---|---|---|
| DENOM_001 | Apostolic Church (Early Church) | 30 | 0 | audited Scripture/patristic citations |
| DENOM_032 | Roman Catholic Church (Latin Rite) | 30 | 0 | CCC, Vatican II, Canon Law, Humani generis |
| DENOM_068 | Eastern Orthodox Church | 28 (+1 partial) | 2 | Nicene Creed, Dositheus, councils, 1848 encyclical, official church sites |
| DENOM_102 | LCMS | 29 | 1 (ESC_06) | Book of Concord, CTCR reports, synodical statements |
| DENOM_144 | SBC | 28 (+1 partial) | 2 | Baptist Faith & Message 2000, SBC resolutions |
| DENOM_153 | UMC | 29 | 1 (CHR_19) | Book of Discipline 2020/2024, umc.org belief pages, Wesley sermons |

### Cross-cutting findings from the packs (no answers were edited)

1. **Multi-option answer cells (splits) are common — review, don't assume a
   defect.** 702 rows across 130 denominations store more than one option id,
   and several packs pair opposite options (DENOM_144 SAL_06 and WOR_08,
   DENOM_032 WOR_08, DENOM_068 ETH_05, DENOM_153 WOR_08). A split may be fully
   valid when the body genuinely teaches both views at once (different wings
   or rites) and the cited evidence shows it; contradiction between the option
   texts alone is not a defect. Each flagged split needs that evidence check
   before gold sets are trusted.
2. **Certainty is often stronger than the official sources allow.** Examples:
   LCMS ETH_09 — proposed "both attraction and acts are inherently sinful"
   contradicts CTCR's "not inherently a willful sin"; UMC ETH_09 / WOR_20 /
   WOR_21 are marked Certain on contested or non-confessional points; Orthodox
   SAL_14 has no verified locus; SBC ESC_02 and SCR_07 are not official SBC
   teaching; Catholic CHR_19 "never separate" outruns CCC 817–818's nuance.
   All are exactly the kind of items the v2 cap rules + blind verifier target.
3. **Wording outruns sources even when a locus exists:** e.g. Catholic
   MET_03/SCR_02 (inerrancy gloss vs Dei Verbum 11), SAL_03 (Anselmian honor
   language vs CCC's broader Paschal account); LCMS SAC_02 "the moment the water
   is applied" vs Small Catechism "to all who believe"; UMC SAC_02 understating
   means-of-grace language.
4. **Several official pages could not be fetched (403/index-only);** each is
   flagged in the pack's §2/§4 as unverified rather than silently cited.
5. **Stored strengths remain `secondary` for all 97 refs** (migration default);
   the packs label official loci `primary` but nothing has been written back to
   D1. If reviewers rely on the cap rule, these strengths must be upgraded with
   a recorded basis.

## 6. Pilot run — DENOM_032, 068, 102, 144, 153 (quick scope: 30 questions, 120 targets each)

Method: one isolated worker session per denomination drafted a sparse checklist
from that denomination's evidence pack; a fresh-context blind verifier received
only the generated verifier packet and returned per-card verdicts; the lead
recorded the verdicts as decisions (auto-approving the listed rule-clean items),
explicitly rejected four listed items that were companions of a rejected card,
and applied everything through the admin API + export pipeline on local D1
(backup: `/tmp/theocompass-d1-pre-pilot.sqlite`).

| ID | Applied changes | Citations recorded | Cards | Verifier: implement / reject | Items implement / reject |
|---|---|---|---|---|---|
| DENOM_032 | 8 | 54 | 12 | 12 / 0 | 120 / 0 |
| DENOM_068 | 16 | 46 | 10 | 9 / 1 | 117 / 3 |
| DENOM_102 | 22 | 79 | 22 | 21 / 1 | 119 / 1 |
| DENOM_144 | 16 | 42 | 32 | 28 / 4 | 116 / 4 |
| DENOM_153 | 35 | 91 | 31 | 28 / 3 | 115 / 5 |
| **Total** | **97** | **312** | **107** | **98 / 9 (91.6 %)** | **587 / 13** |

- `source_refs` grew from 98 to 410 rows (14 inferred); every recorded source
  carries a strength. Resulting export: `data/TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv`.
- 600 items decided: 587 implement, 13 not_implement, 0 pending. All 107 cards
  were judged by the blind verifier; 9 (8.4 %) were rejected, so the stored data
  kept the original answer for those items.
- Card rejections (kept the original data):
  - 068 `ETH_05:option_ids` — no cited Orthodox source addresses evolution.
  - 102 `WOR_06:option_ids` — the cited Lutheran symbols do not discuss images.
  - 144 `ESC_02:option_ids` — the SBC denies an official end-times stance.
  - 144 `ETH_05:answer_text`, `ETH_05:option_ids` — sources affirm direct
    creation but never an old universe or progressive creation.
  - 144 `ETH_09:option_ids` — sources condemn acts/unions, not attraction itself.
  - 153 `CHR_19:option_ids` — A03 rested only on an unstated inference.
  - 153 `ESC_02:option_ids` — sources deny Rapture teaching and allow A03 and A04.
  - 153 `ETH_09:option_ids` — "Fully affirming" outruns the 2024 Discipline's
    permissive, conscience-protected settlement.
- Four listed items were explicitly rejected by the lead because they were
  companions of a rejected card and auto-approving them would have applied the
  same rejected narrowing through `answer_text` (which clears `option_ids` when
  set alone): 068 `ETH_05:answer_text`, `ETH_05:certainty`; 153
  `CHR_19:answer_text`, `ESC_02:answer_text`.
- Cost (from worker session logs; verifier-session cost not yet measured):
  the five drafter workers used 392 model steps, 472,888 output tokens and
  52.95M total tokens in sum — on average **78 steps, 94.6K output tokens and
  10.6M total tokens per denomination**. Against the baseline in §1 (~112.9K
  output and ~15.0M total per completed review) that is ~0.84× output and ~0.70×
  total: **the 10×/100× efficiency target was not reached by this pilot**, which
  mainly validates the accuracy gate. The lead session and the 5 blind
  verifiers are not in that figure (the `--since` window also counts the whole
  lead session, so it overstates pilot cost).

## 7. Next steps (proposed)

1. User spot-checks the 9 blind-verifier rejections (and samples implement
   verdicts) — the pilot's accuracy evidence so far is the verifier agreement,
   not an external ground truth.
2. Close the cost gap before scaling out: the dominant drafter cost is reading
   the whole evidence pack and emitting card rationales; per-question evidence
   excerpts and a tighter card threshold are the next cost experiments, to be
   re-measured on the same 5 packs.
3. Then extend in small batches (5–10 denominations), quick scope first, with
   the user naming quick/standard/deep each time; `standard` (30 Q) and `deep`
   (65 Q) scopes have no pilot yet.
4. Commit or revert the pilot export (`DENOM_032/068/102/144/153` changes in
   the export TSV) on the user's decision.

## 8. Commands used

- `node --test --test-reporter=tap test/*.test.mjs` → 112 tests, 110 pass, 2 fail
  (the 2 are the pre-existing CHR_19/15-word baseline failures on the applied
  corpus; +3 new tests this round: evidence-pack generator ×2, verifier cap ×1).
- `node scripts/verifier-packet.mjs denomination-data:quick:DENOM_001 [--apply]`
- `python3` ledger lint: 6 packs × 30 rows, all rows 6 pipe-delimited columns,
  0 `**no citation**`; TODO rows: 032 0, 068 2 (+1 partial), 102 1, 144 2 (+1 partial), 153 1.
- Pilot: `tc_authoring_checklist_decide` per taskKey → `verifier-packet.mjs <taskKey> --apply /tmp/verdicts-<ID>.json`
  → `tc_authoring_apply_batch {batchId}` → masters:export 6.5s, build:precomputed 6.0s,
  generate:seed 0.6s; `sqlite3` verified 312 new `source_refs` rows (410 total) and
  that rejected rows kept their original values.
