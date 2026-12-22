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
  10.6M total tokens per denomination**. The lead session and the 5 blind
  verifiers are not in that figure (the `--since` window also counts the whole
  lead session, so it overstates pilot cost).
- **⚠ These pilot cost numbers are contaminated and do not measure steady-state
  drafting cost.** While the pilot ran, the harness process still held the
  previous build of the authoring plugin: `tc_authoring_checklist_save` rejected
  the new sparse `proposals` input ("items must not be empty"). Each drafter
  therefore had to read plugin/rules code, build and debug materialisation
  scripts in `/tmp`, and call the plugin through `/tmp/tc-drive.mjs` via bash.
  Of the five workers' 396 tool calls, 298 were bash commands and **210 of those
  (70 %) were tooling workarounds** (reading `plugins/theocompass-authoring`,
  `shared/rules`, `docs/DATA_AUTHORING_RULES.md`, `tc-drive`, or calling
  `tc_authoring_*` through bash); direct `tc_authoring_*` tool calls numbered
  only 4–8 per worker. Read-only evidence: session logs under
  `~/.dsh/sessions/--Users-orian-Projects-TheoCompass--/` (workers
  `3ac8d8ab`, `57d47652`, `76daaec9`, `83a9af10`, `c7a6b6c6`).
  The figures above are therefore an **upper bound of an incident-affected
  run**, not a cost measurement of the v2 workflow. A clean re-measurement needs
  a harness restart (to drop the cached plugin module) before drafting another
  batch.

## 7. Next steps (proposed)

1. User spot-checks the 9 blind-verifier rejections (and samples implement
   verdicts) — the pilot's accuracy evidence so far is the verifier agreement,
   not an external ground truth.
2. Restart the DSH process once so the harness loads the committed plugin build
   (its in-process module cache still serves the pre-v2 `index.js`), then
   re-measure the drafting cost on the same five packs to replace the
   incident-contaminated numbers above.
3. Extend in small batches (5–10 denominations), quick scope first, with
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

## 8. Cost round (2026-12-22, after the pilot commit)

### 8.1 Per-question evidence excerpts (implemented)

`plugins/theocompass-authoring/scripts/evidence-excerpts.mjs` splits a researched
pack into one compact file per question:

```
node plugins/theocompass-authoring/scripts/evidence-excerpts.mjs DENOM_068
# → .theocompass/authoring/evidence/DENOM_068/{CHR_01.md, …, _index.md, _sources.md, _shared-cautions.md}
```

Each excerpt carries only that question's ledger row, the §4 caution lines that
name it, and the §2 sources its evidence points at (acronyms like `CCC` / `LG`
and title words are matched; ambiguous words that appear in many source titles
are ignored). Sources that cannot be matched automatically fall back to
`_sources.md`, a compact list of every §2 source with URL and strength.
Cautions naming no question go to `_shared-cautions.md`. `_index.md` lists
bytes, caution count, matched sources, and a flag for rows whose ledger cell
says TODO/unverified. Nothing is decided by the script; cell text is verbatim
(with markdown `**`/backticks removed in titles and bullets).

| Pack | Pack bytes | Avg excerpt bytes | Min–Max | `_sources.md` | Excerpts with 0 auto-matched sources |
|---|---|---|---|---|---|
| DENOM_001 | 11,103 | 681 | 544–1,054 | 0 (2 prose entries, citations inline) | 0 |
| DENOM_032 | 27,072 | 1,450 | 858–2,460 | 2,946 | 0 |
| DENOM_068 | 25,943 | 1,848 | 741–3,496 | 1,782 | 0 |
| DENOM_102 | 30,919 | 1,361 | 649–3,173 | 3,067 | 5 (AC/FC abbreviations) |
| DENOM_144 | 29,308 | 1,283 | 634–2,629 | 1,971 | 14 (BF&M abbreviation) |
| DENOM_153 | 53,829 | 3,614 | 1,446–5,301 | 5,746 | 0 |

Reading one question's evidence therefore costs roughly 0.5–5 KB instead of
26–54 KB for the whole pack (plus ~2–6 KB one-time for `_sources.md` when a URL
is needed). Tests: `test/evidence-excerpt.test.mjs` (2 tests).

### 8.2 Card threshold — data says do not raise it

Across the 600 pilot items there were 107 changes (97 applied, 10 rejected by
the blind verifier) and 107 cards. Change items by drafter score: 1→2 (0
rejected), 5→37 (3 rejected), 6→6 (1 rejected), 7→48 (4 rejected), 8→13 (2
rejected), 9→1 (0 rejected). Simulation of the card gate (`score >= T`):

| Threshold | Cards | Change cards | Rejected change items still carded | Change items listed & auto-approved | Verifier-rejected changes that drop off the card list |
|---|---|---|---|---|---|
| ≥5 | 156 | 105 | 10 | 2 | 0 |
| ≥6 | 114 | 68 | 7 | 39 | 3 |
| ≥7 (current) | 107 | 62 | 6 | 45 | 4 (caught only by the lead's later overrides) |
| ≥8 | 15 | 14 | 2 | 93 | 8 |
| ≥9 | 1 | 1 | 0 | 106 | 10 |

**Raising the threshold to 8 would cut cards by 86 % (107→15) but would let 8 of
the 10 verifier-rejected changes through un-reviewed.** The threshold is an
accuracy gate, not a cost knob, so it stays at 7. If anything, moving it to 6
costs only 7 more cards across 600 items (+6.5 %) and puts the one rejected
score-6 change on the card list — a small accuracy gain, not a cost saving.

### 8.3 What is left for the next cost step

- Re-measure drafting cost cleanly after the DSH restart (§7 item 2), using the
  excerpt files (`_index.md` first) so workers open only the excerpts they need.
- The clean-run budget to beat: baseline §1 ~112.9K output / ~15.0M total per
  completed review; pilot-drafters (contaminated) 94.6K output / 10.6M total.

## 9. Clean re-measurement after the harness restart (2026-12-22)

After `cbb6b74` the harness was restarted, so the committed plugin build was
loaded. Same five packs, same quick scope, fresh context.

**Setup.** Local D1 was temporarily restored to the pre-pilot snapshot (98
`source_refs`), the five post-pilot review/brief files were parked, the
evidence excerpts were regenerated with the committed script, and the local
admin API was started. Five fresh drafter subagents (one per pack, no shared
context) were each given only their taskKey and the same instructions: call
`tc_authoring_context` once, read `_index.md` first and then only the
per-question excerpts needed, save once with sparse `proposals` via
`tc_authoring_checklist_save`; no `decide` / `apply` / `export`, no repo
edits, no scripts. Window 15:46:53Z–15:51:29Z (review files created 15:47:12Z).
Post-pilot D1/reviews/briefs were then restored (409 `denomination_answers`
refs; the five reviews are back to the applied pilot state).

| Pack | Steps (old → clean) | Output tokens (old → clean) | Total tokens (old → clean) |
|---|---|---|---|
| DENOM_032 | 81 → 15 | 94,567 → 37,895 | 10.93M → 1.77M |
| DENOM_068 | 103 → 26 | 87,203 → 41,656 | 14.26M → 3.10M |
| DENOM_102 | 62 → 33 | 73,211 → 52,387 | 7.75M → 4.21M |
| DENOM_144 | 66 → 21 | 88,407 → 37,523 | 8.69M → 2.36M |
| DENOM_153 | 80 → 42 | 129,500 → 65,329 | 11.32M → 5.72M |
| **Total (avg per pack)** | **392 → 137** (78.4 → 27.4) | **472,888 → 234,790** (94,578 → 46,958) | **52.95M → 17.17M** (10.59M → 3.43M) |

- Steps −65.1 % (2.86× fewer), output tokens −50.3 % (2.01× fewer), total
  tokens −67.6 % (3.08× fewer); tool calls 396 → 246 (−37.9 %); bash
  298 → 75 (−74.8 %).
- Against the §1 baseline (~112.9K output / ~15.0M total per completed
  review): output −58.4 % (2.4× fewer), total −77.1 % (4.4× fewer).
  **Not** the 100× target — a real but single-digit-factor gain.

**Was it clean?**

- All five reviews were saved natively with sparse `proposals`
  (32 / 45 / 51 / 46 / 44 proposals → 120 items each); no proposal-building
  scripts, no plugin-library drives via Node, no repo edits, no
  `decide` / `apply` / `export`. Four of nine save attempts were rejected by
  real rule validation and fixed in-conversation: DENOM_032 (2 answer_text
  word-length), DENOM_144 (2 word-length), DENOM_153 (8 word-length, then the
  technical term "penal substitution" on SAL_03); DENOM_068 and DENOM_102
  saved first try.
- Remaining non-model overhead: of 75 bash calls, 35 were workers reading the
  oversized brief (the ~69 KB JSON / spilled `tc_authoring_context` output),
  13 shell-read excerpt files, 14 read rules or rule source (13 of them by
  DENOM_153 after its save errors), 9 inspected data/docs, 4 misc. DENOM_032
  used no bash at all. Each worker made 34–37 `read` calls (index, excerpts,
  `_sources.md`).
- The clean drafts are **not** the pilot decisions and were not applied or
  blind-verified: they produced 85 changes / 101 cards (032: 4 / 15,
  068: 18 / 16, 102: 24 / 24, 144: 14 / 17, 153: 25 / 29) versus the pilot's
  97 changes / 107 cards (expected — drafted against the pre-pilot state).
  Archived under `/tmp/pilot-remeasure/fresh/` (outside the repo).

**Where the next cost win is.** The brief payload (~69 KB JSON per pack, one
spilled context result) and save-error retries dominate the remaining steps.
Slimming the `tc_authoring_context` output and surfacing the word/technical-term
rule failures before saving are the obvious next levers.

## 10. One-pass rework and never-neutral policy (2026-12-22)

Full details: [AUTHORING_ONEPASS.md](./AUTHORING_ONEPASS.md).

- Policy: docs/DATA_AUTHORING_RULES.md §3.2–3.3, brief.js `DENOMINATION_RULES`
  (digest `2026-12-22.4`) and evidence-pack gaps now forbid silence/midpoint
  as a fallback when evidence is missing; order is primary → solid secondary
  → inferred probable stance (`Leaning` + inferred citation stating the
  basis). Silence remains only a justified positive judgement.
- Workflow: `scripts/onepass.mjs prompt|save` (single tool-less subagent, one
  JSON reply, deterministic validation + sparse proposals). Rework targets =
  lazy silences ∪ legacy dirty answered rows (overlong / concatenated /
  uncited); untouched answered rows keep their stored citations.
- Run on DENOM_002…010 quick by one child session: 170 rows reworked (all
  Leaning + inferred citation, 0 silences), then approved, applied and
  exported (all 9 reviews 120/120 applied; silences 201 → 34 in local D1).
  Child cost 758,924 total / 105,488 output / 4 steps for 9
  denominations → per denomination 84.3K total, 11.7K output, 0.44 steps:
  ≈41× fewer total tokens and ≈62× fewer steps than the clean pilot, ≈178×
  fewer total tokens than the §1 baseline. Not 100× vs the clean pilot —
  the harness per-turn prefix (~84–91K cached tokens) is now the binding floor.
