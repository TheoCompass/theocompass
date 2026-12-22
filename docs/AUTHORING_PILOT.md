# Authoring v2 — pilot report (quick scope, 2026-12-22)

Status: **pilot groundwork done; full authoring pilot not yet run**. Nothing in this
report changed D1 data except the previously audited DENOM_001 citations.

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

## 6. Next steps (proposed)

1. Review the flagged split rows (at least DENOM_001 CHR_19 and the packs'
   multi-option rows) for genuine two-view teaching and adequate evidence —
   valid splits stay; unsupported ones are corrected. Needs a decided scope
   from the user.
2. Run the actual pilot authoring window on 3–5 of these packs via the v2
   plugin with gold fixtures; score with `eval-gold.mjs`, measure tokens/steps
   with `authoring-metrics.mjs --since`, and gate on the agreed ≥10× target.
3. User spot-checks the blind verifier overrides and samples implement verdicts.
4. Only then extend to the remaining 224 denominations, quick scope first, with
   the user naming quick/standard/deep each time.

## 7. Commands used

- `node --test --test-reporter=tap test/*.test.mjs` → 112 tests, 110 pass, 2 fail
  (the 2 are the pre-existing CHR_19/15-word baseline failures on the applied
  corpus; +3 new tests this round: evidence-pack generator ×2, verifier cap ×1).
- `node scripts/verifier-packet.mjs denomination-data:quick:DENOM_001 [--apply]`
- `python3` ledger lint: 6 packs × 30 rows, all rows 6 pipe-delimited columns,
  0 `**no citation**`; TODO rows: 032 0, 068 2 (+1 partial), 102 1, 144 2 (+1 partial), 153 1.
