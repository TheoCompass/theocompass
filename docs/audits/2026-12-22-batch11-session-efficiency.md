# Batch 11 session efficiency report — DENOM_016–031 (metadata + quick answers)

Date: 2026-12-22 (Europe/Paris, CET = UTC+01:00). Scope: the batch-review session tree that reviewed metadata and quick-mode answers for DENOM_016–031. All figures are reconstructed from the harness session logs (`~/.dsh/sessions/--Users-orian-Projects-TheoCompass--/<id>/session.v4.jsonl.zstd`, decompressed to `/tmp/sess/*.jsonl`) and from tool results recorded in those logs. Nothing is estimated from outside the logs except where a baseline is explicitly marked as user-supplied.

**Accounting rule.** A *model step* = one assistant message with a `usage` object (`step/end` shares the same `message.id`; deduplicated by message id — 860 unique assistant messages in scope). `totalTokens = inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens`; `cacheWriteTokens` is 0 on every step. `inputTokens`/`cacheReadTokens` are the harness-metered prompt tokens (template/system/tool text is inside them and cannot be separated). Per-step rows are in the companion CSV; their sums equal the session totals exactly.

## 1. Data inventory & coverage

| Record | Session ID | Parent / depth | Role | Label | First–last event in scope (local) | Steps |
|---|---|---|---|---|---|---|
| Root | `session-271d67f0-cc95-47fd-8613-caa571a3c1ec` | — / 0 | coordinator | root | 21:18:16.857 → 21:46:11.646 (turn 1; created 21:18:16.857) | 159 |
| Child | `c6f66baa-f31a-42fe-bafe-4903017bab6c` | root / 1 | drafting subagent | worker a (016–019) · DENOM_016–019 | 21:22:26.080 → 21:31:42.652 | 104 |
| Child | `c6453714-1ad5-4cc8-a118-49230e611e7f` | root / 1 | drafting subagent | worker b (020–023) · DENOM_020–023 | 21:22:26.085 → 21:43:13.256 | 296 |
| Child | `99a7d1c9-9c39-4806-98c6-8e372ca36fce` | root / 1 | drafting subagent | worker c (024–027) · DENOM_024–027 | 21:22:26.105 → 21:36:47.713 | 178 |
| Child | `1ab66d4b-3e4d-4430-98cc-211acb6b4169` | root / 1 | drafting subagent | worker d (028–031) · DENOM_028–031 | 21:22:26.130 → 21:33:14.899 | 123 |

**Coverage.** All 16 denominations are covered: 4 worker sessions × 4 denominations; every denomination has 30/30 quick rows reviewed (480 total), and every worker session is a direct child of the root (`parentSession` = root; `delegationDepth` 1). There are no other subagents in this tree — no separate researcher, no verifier session (0 sessions; research, pack writing and self-validation were done inside the four drafting subagents). A different earlier session (`session-ed38d8eb-…`, oldest created 18:0x) is not part of this task tree and is excluded.

**Excluded.** Root **turn 2** is the request that asked me to produce this report (started 21:48:42.098, still running at snapshot 21:52:08). It is self-referential and not part of the batch, so it is excluded from every total and table; its partial snapshot was 4 steps / 602,360 total tokens (6,616 input + 1,440 output + 594,304 cacheRead).

**Missing vs zero.**
- Not present in logs: any USD cost, price, or cache-pricing field; any per-denomination token boundary inside a worker session; persisted text of soft warnings; separate researcher/verifier session usage (there were none).
- Present and truly zero: `cacheWriteTokens` (0 on all 860 steps); silence rows (0/480); mixed-provenance rows (0); validation/apply failures after fixes (0).
- Truncation: no truncated usage fields found. `inputTokens`+`outputTokens`+`cacheReadTokens` = `totalTokens` on every step; CSV sums equal JSON totals.

## 2. Cost & steps

### Per-session totals (root turn 1 + 4 workers)

| Session | Role | Steps | Tool calls | Input | Output | Cache read | Total | Wall s | Σ step time s | Generation s | Tool time s |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `root(271d67f0)` · root/coordinator | root_coordinator | 159 | 176 | 218,159 | 106,808 | 20,830,336 | 21,155,303 | 1,597.48 | 1,592.21 | 492.39 | 1,099.82 |
| `c6f66baa` · worker a (016-019) | drafting_subagent | 104 | 103 | 382,168 | 95,915 | 14,834,688 | 15,312,771 | 556.57 | 553.77 | 446.05 | 107.73 |
| `c6453714` · worker b (020-023) | drafting_subagent | 296 | 300 | 574,913 | 218,272 | 39,545,344 | 40,338,529 | 1,247.17 | 1,240.14 | 1,155.01 | 85.13 |
| `99a7d1c9` · worker c (024-027) | drafting_subagent | 178 | 188 | 455,042 | 144,937 | 24,539,647 | 25,139,626 | 861.61 | 857.26 | 750.32 | 106.94 |
| `1ab66d4b` · worker d (028-031) | drafting_subagent | 123 | 122 | 306,554 | 113,504 | 17,201,024 | 17,621,082 | 648.77 | 645.66 | 523.20 | 122.46 |
| **Total (5 sessions)** | | **860** | **889** | **1,936,836** | **679,436** | **116,951,039** | **119,567,311** | | **4889.04** | **3366.96** | **1522.08** |

Session IDs (full): root `session-271d67f0-cc95-47fd-8613-caa571a3c1ec`; workers `c6f66baa-f31a-42fe-bafe-4903017bab6c`, `c6453714-1ad5-4cc8-a118-49230e611e7f`, `99a7d1c9-9c39-4806-98c6-8e372ca36fce`, `1ab66d4b-3e4d-4430-98cc-211acb6b4169`.

`Σ step time` = sum over steps of (generation + tool time); `generation` = step start → assistant message complete; `tool time` = tool/call → tool/result. Values are wall-clock durations, not sums of model latency across parallel requests.

### Tool calls by name (all 5 sessions, 889 calls)

| Tool | Calls | Tool | Calls | Tool | Calls | Tool | Calls |
|---|---|---|---|---|---|---|---|
| `bash` | 691 | `save_token_expand` | 11 | `decompress` | 5 | `todo_write` | 1 |
| `read` | 110 | `apply_patch` | 8 | `subagent` | 4 | `web_fetch` | 1 |
| `compress` | 27 | `write` | 7 | `search_context` | 2 | `list_agents` | 1 |
| `web_search` | 13 | `wait_agent` | 6 | `tc_authoring_context` | 1 | `edit` | 1 |

Root tool calls (176): bash 145, read 9, wait_agent 6, subagent 4, compress 3, apply_patch 3, web_search 2, tc_authoring_context 1, todo_write 1, web_fetch 1, list_agents 1. Workers total 713 tool calls; per-worker: a 103; b 300; c 188; d 122.

### By role

| Role | Sessions | Steps | Tool calls | Input | Output | Cache read | Total | Share of total |
|---|---|---|---|---|---|---|---|---|
| Root / coordinator | 1 | 159 | 176 | 218,159 | 106,808 | 20,830,336 | 21,155,303 | 17.69% |
| Drafting subagents (research + pack writing + drafting + self-validation) | 4 | 701 | 713 | 1,718,677 | 572,628 | 96,120,703 | 98,412,008 | 82.31% |
| Separate research subagents | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0% |
| Verifiers | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0% |
| Other | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0% |

There were no separate research or verifier roles: all 4 subagents are `drafting_subagent` and also performed web research, pack writing and self-validation. `other` = 0. Root output 106,808 (15.7%), workers output 572,628 (84.3%).

### Per-step usage

Logged per assistant message (`step/end.usage`). Every step (860 rows) is in [the steps CSV](2026-12-22-batch11-session-efficiency-steps.csv) with session, role, turn, step, start/end, duration, generation, tool time, input, output, cacheRead, cacheWrite, total and tool names. Sums: input 1,936,836 · output 679,436 · cacheRead 116,951,039 · cacheWrite 0 · total 119,567,311 — byte-identical to the JSON totals. No assistant message is counted twice (860 unique message ids; root 159 + workers 104+296+178+123).

Top 5 most expensive individual steps (all are near the end of worker-a `c6f66baa`, where the worker's context was largest; note how total is dominated by cacheRead):

| Rank | Session | Step | Time | Input | Output | CacheRead | Total | Gen s | Tool(s) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | c6f66baa | 98 | 21:31:18 | 2,523 | 2,180 | 220,544 | 225,247 | 8.02 | compress |
| 2 | c6f66baa | 97 | 21:31:17 | 14,810 | 103 | 208,000 | 222,913 | 1.38 | bash |
| 3 | c6f66baa | 96 | 21:30:43 | 4,678 | 12,425 | 205,696 | 222,799 | 33.22 | write |
| 4 | c6f66baa | 95 | 21:30:42 | 3,380 | 223 | 204,544 | 208,147 | 1.62 | read |
| 5 | c6f66baa | 94 | 21:30:38 | 20,715 | 705 | 186,112 | 207,532 | 3.58 | bash |

### Top 5 most expensive sessions

| Rank | Session | Total | Output | Steps | Share of batch total |
|---|---|---|---|---|---|
| 1 | `c6453714` · worker b (020-023) | 40,338,529 | 218,272 | 296 | 33.7% |
| 2 | `99a7d1c9` · worker c (024-027) | 25,139,626 | 144,937 | 178 | 21.0% |
| 3 | `root(271d67f0)` · root/coordinator | 21,155,303 | 106,808 | 159 | 17.7% |
| 4 | `1ab66d4b` · worker d (028-031) | 17,621,082 | 113,504 | 123 | 14.7% |
| 5 | `c6f66baa` · worker a (016-019) | 15,312,771 | 95,915 | 104 | 12.8% |

### Per-denomination figures (allocation estimate)

Each of the 4 workers handled exactly 4 denominations in its own session. Because the logs carry **no per-denomination token boundary**, each worker's session totals are split **evenly ÷4** — this is an allocation estimate, not a measured per-denomination cost. `All-in` adds an amortized share of the root turn-1 totals (root ÷16) and reports the batch wall-clock ÷16. `Subagent wall` = worker session duration ÷4.

| Denom | Name | Worker | Subagent total tokens | Subagent output | Subagent steps | Subagent wall s | All-in total tokens | All-in output | All-in steps | End-to-end wall s |
|---|---|---|---|---|---|---|---|---|---|---|
| DENOM_016 | Encratites | worker a | 3,828,192.80 | 23,978.80 | 26.00 | 139.14 | 5,150,399.20 | 30,654.20 | 35.94 | 99.84 |
| DENOM_017 | Montanists (New Prophecy) | worker a | 3,828,192.80 | 23,978.80 | 26.00 | 139.14 | 5,150,399.20 | 30,654.20 | 35.94 | 99.84 |
| DENOM_018 | Quartodecimans | worker a | 3,828,192.80 | 23,978.80 | 26.00 | 139.14 | 5,150,399.20 | 30,654.20 | 35.94 | 99.84 |
| DENOM_019 | Alogi | worker a | 3,828,192.80 | 23,978.80 | 26.00 | 139.14 | 5,150,399.20 | 30,654.20 | 35.94 | 99.84 |
| DENOM_020 | Theodotians (Dynamic Monarchians) | worker b | 10,084,632.20 | 54,568 | 74.00 | 311.79 | 11,406,838.70 | 61,243.50 | 83.94 | 99.84 |
| DENOM_021 | Sabellians (Modalists) | worker b | 10,084,632.20 | 54,568 | 74.00 | 311.79 | 11,406,838.70 | 61,243.50 | 83.94 | 99.84 |
| DENOM_022 | Novatianists | worker b | 10,084,632.20 | 54,568 | 74.00 | 311.79 | 11,406,838.70 | 61,243.50 | 83.94 | 99.84 |
| DENOM_023 | Paulianists (Samosatenes) | worker b | 10,084,632.20 | 54,568 | 74.00 | 311.79 | 11,406,838.70 | 61,243.50 | 83.94 | 99.84 |
| DENOM_024 | Manichaeans | worker c | 6,284,906.50 | 36,234.20 | 44.50 | 215.40 | 7,607,112.90 | 42,909.80 | 54.44 | 99.84 |
| DENOM_025 | Melitians | worker c | 6,284,906.50 | 36,234.20 | 44.50 | 215.40 | 7,607,112.90 | 42,909.80 | 54.44 | 99.84 |
| DENOM_026 | Donatists | worker c | 6,284,906.50 | 36,234.20 | 44.50 | 215.40 | 7,607,112.90 | 42,909.80 | 54.44 | 99.84 |
| DENOM_027 | Arians | worker c | 6,284,906.50 | 36,234.20 | 44.50 | 215.40 | 7,607,112.90 | 42,909.80 | 54.44 | 99.84 |
| DENOM_028 | Borborites | worker d | 4,405,270.50 | 28,376 | 30.75 | 162.19 | 5,727,476.90 | 35,051.50 | 40.69 | 99.84 |
| DENOM_029 | Audians | worker d | 4,405,270.50 | 28,376 | 30.75 | 162.19 | 5,727,476.90 | 35,051.50 | 40.69 | 99.84 |
| DENOM_030 | Messalians (Euchites) | worker d | 4,405,270.50 | 28,376 | 30.75 | 162.19 | 5,727,476.90 | 35,051.50 | 40.69 | 99.84 |
| DENOM_031 | Imperial Nicene Church | worker d | 4,405,270.50 | 28,376 | 30.75 | 162.19 | 5,727,476.90 | 35,051.50 | 40.69 | 99.84 |
| **Mean** | | | **6,150,750.50** | **35,789.25** | **43.81** | **207.13** | **7,472,956.94** | **42,464.75** | **53.75** | **99.84** |

Worker-only per-denomination totals fall between 3,828,192.80 (worker-a) and 10,084,632.20 (worker-b); worker-b is 33.7% of the whole batch. Sum of the 16 subagent-allocated totals = 98,412,008 (exact); all-in totals sum to 119,567,311 up to rounding of the displayed per-row values.

### Structural ratios (derived)

- cacheRead = **97.81%** of total; input = 1.62%; output = 0.57%. Total tokens ≈ **176.0×** output tokens.
- Tokens per model step: **139,031.80** (range across sessions ≈133K–147K); output per step 790. Cost scales with number of steps × context size, not with visible answer length.
- Root = 17.69% of total tokens (21,155,303), workers = 82.31% (98,412,008).

## 3. Wall-clock & concurrency

### Elapsed

- First event (root `createdAt`) 21:18:16.857 → last batch event (root turn-1 end) 21:46:11.646: **1,674.79 s = 27.91 min**.
- Active turn-1 window (21:19:34.169 → 21:46:11.646): **1,597.48 s = 26.62 min**. The 77.31 s gap between creation and turn start is idle/first-token latency, not work.

### Per-session timing (root turn 1 + workers)

| Session | Start | End | Duration s | Σ active model-step time s | Generation s | Tool time s |
|---|---|---|---|---|---|---|
| `root(271d67f0)` · root/coordinator | 21:19:34.169 | 21:46:11.646 | 1,597.48 | 1,592.21 | 492.39 | 1,099.82 |
| `c6f66baa` · worker a (016-019) | 21:22:26.080 | 21:31:42.652 | 556.57 | 553.77 | 446.05 | 107.73 |
| `c6453714` · worker b (020-023) | 21:22:26.085 | 21:43:13.256 | 1,247.17 | 1,240.14 | 1,155.01 | 85.13 |
| `99a7d1c9` · worker c (024-027) | 21:22:26.105 | 21:36:47.713 | 861.61 | 857.26 | 750.32 | 106.94 |
| `1ab66d4b` · worker d (028-031) | 21:22:26.130 | 21:33:14.899 | 648.77 | 645.66 | 523.20 | 122.46 |

∑ active model-step time across sessions = 4,889.04 s (root 1,592.21 + workers 3,296.83). Worker session durations: a 556.57 s, b 1,247.17 s (critical path), c 861.61 s, d 648.77 s; window from first worker start 21:22:26.080 to last worker end 21:43:13.256 = **1,247.18 s**.

### Concurrency (overlapping timestamp intervals, batch window 21:19:34.169–21:46:11.646)

| Layer | Intervals | Sum duration s | Average concurrency over window | Peak | Peak time | Active at peak |
|---|---|---|---|---|---|---|
| Sessions (turn1 start→end) | 5 | 4,911.6 | 3.07 | 5 | 21:22:26.130 | root, c6f66baa, c6453714, 99a7d1c9, 1ab66d4b |
| Model steps (step start→end) | 860 | 4,889.0 | 3.06 | 5 | 21:22:26.636 | root, c6f66baa, c6453714, 99a7d1c9, 1ab66d4b |
| Generation only (step start→assistant complete) | 860 | 3,367.0 | 2.11 | 5 | 21:22:26.636 | root, c6f66baa, c6453714, 99a7d1c9, 1ab66d4b |
| Worker steps only | 701 | 3,296.8 | 2.06 | 4 | 21:22:26.636 | c6f66baa, c6453714, 99a7d1c9, 1ab66d4b |

- Peak concurrent sessions = **5** (root + 4 workers) reached at 21:22:26.130; peak concurrent model steps = **5** at 21:22:26.636; generation-only peak = 5. Peak concurrent worker sessions/steps = 4. Average concurrency over the createdAt→end span = 2.92 steps.
- Time-at-level (model steps): 1 → 349.9 s, 2 → 384.7 s, 3 → 212.8 s, 4 → 102.0 s, 5 → 544.7 s, 0 → 3.2 s. So the team ran at 4–5 concurrent steps for ≈647 s (over half of the worker window), which is why wall time is set by the slowest worker rather than the sum of sessions.

### How wall-clock was spent (estimate from step timestamps + heuristic category of each step's tools)

| Team phase | Start → End | Wall s | Min | Share of elapsed |
|---|---|---|---|---|
| created→turn1 start (idle gap) | 21:18:16.857 → 21:19:34.169 | 77.31 | 1.29 | 4.6% |
| root orientation & setup | 21:19:34.169 → 21:22:26.080 | 171.91 | 2.87 | 10.3% |
| parallel production window (root + 4 workers; worker-b critical path) | 21:22:26.080 → 21:43:13.256 | 1,247.18 | 20.79 | 74.5% |
| final validation, quick apply, export, verification, docs | 21:43:13.256 → 21:46:11.646 | 178.39 | 2.97 | 10.7% |

During the 1,247.18 s parallel production window, workers were researching/pack-writing; the root concurrently did its own metadata research/review/apply (113.4 s) and otherwise waited for or spot-checked workers (wait_agent 1,031 s). Post-worker validation/apply/export/verification/docs took 178.39 s.

**All-session person-time by activity category** (sum over the 5 sessions; concurrent time counted in each session; 4,889.0 s total). Method is a keyword/tool-name heuristic — treat as estimate:

| Category | Steps | Step time s | Share |
|---|---|---|---|
| research | 583 | 2,580.4 | 52.8% |
| coordination_wait | 6 | 1,031.0 | 21.1% |
| context_memory | 44 | 352.7 | 7.2% |
| pack_writing_drafting | 13 | 229.6 | 4.7% |
| coordination_checks | 65 | 176.0 | 3.6% |
| orientation_setup | 40 | 161.1 | 3.3% |
| metadata_review_apply | 20 | 113.4 | 2.3% |
| validation_dryrun | 41 | 108.4 | 2.2% |
| validation_apply_verify | 14 | 39.2 | 0.8% |
| report_docs | 10 | 36.5 | 0.7% |
| reply_conversion | 18 | 33.0 | 0.7% |
| final_answer_no_tool | 4 | 21.8 | 0.4% |
| coordination_delegate | 2 | 6.1 | 0.1% |

**Headline buckets:**
- Workers — research & pack writing: **2,810 s** (research 2,580.4 + pack writing 229.6; 85.2% of worker person-time).
- Workers — reply drafting / conversion + self-validation (dry-run, fixes): **141.3 s** (4.3% of worker person-time).
- Workers — context management (compress/decompress): 323.8 s (9.8%).
- Root — metadata review + apply: 113.4 s; orientation/setup: 161.1 s; waiting for workers: 1,031.0 s; spot checks: 176.0 s; final validation/apply/export/verify: 39.2 s; docs: 36.5 s.

Caveat: the heuristic labels all read/web/analysis bash as `research`; some of it is evidence extraction. It does not include "thinking" outside tool steps because generation is already inside each step's wall time. The wall-clock split is therefore approximate; the phase timestamps are exact.

## 4. Quality & validation (only what the session/tool data shows)

- **Rows:** 480 reviewed, 480 saved, 30 per denomination, 0 silent rows, 0 failed saves.
- **Provenance:** sourced-only rows **112**; inferred-only rows **368**; silence **0**; mixed-provenance rows **0**.
- **Citations recorded:** 538 total (368 inferred-row bases + 170 non-inferred references). Non-inferred strengths: primary 117, secondary 52, contested 1 (from pack ledgers; these 170 = pack-parsed refs, matching the post-apply DB counts). Certainty caps respected: no inferred row is Certain; every Certain row has ≥1 primary source.
- **Certainty (quick scope):** Certain 17 · Pretty Sure 103 · Leaning 322 · Not Sure 38.
- **Tolerance (quick scope):** Discerning 277 · Opposed 171 · Charitable 16 · Salvation issue 11 · Extremely Accepting 5.
- **Metadata reviews:** 16 reviews × 7 items = 112 items; 40 changed, 72 kept; all 112 decided Implement; 16/16 applied OK (0 failures); 11 citations recorded.
- **Quick-mode reviews:** change/keep per denom = 016 56/64 · 017 62/58 · 018 62/58 · 019 47/73 · 020 68/52 · 021 66/54 · 022 67/53 · 023 71/49 · 024 81/39 · 025 60/60 · 026 44/76 · 027 62/58 · 028 51/69 · 029 34/86 · 030 59/61 · 031 56/64. All 120 items per denom decided Implement (1,920). Applied: 16/16 denominations OK, 0 failed; 946 changed values written, 974 keeps unchanged, 538 citations recorded.
- **Export:** success, exit code 0 — masters ~7.0 s, precomputed ~6.2 s, seed SQL ~0.7 s; changed `data/TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv`.
- **Post-apply DB verification (independent re-read, not just tool OK):** quick rows 480; sourced-only 112; inferred-only 368; certainty 17/103/322/38; tolerance 277/171/16/11/5 — identical to the saved reply files and pack parse. Also: `generate_sql_seed --check-only` exit 0, `test_seed_axes` exit 0, `check_export_roundtrip` exit 0, `test_roadmap_seed` exit 0.
- **Validation errors found and resolved (draft phase):** 16 packs were dry-run validated; 14 were clean on the first run and 2 needed fixes (9 row-level errors): worker-b `DENOM_022` failed with 8 basis-too-long errors (max 25 words; e.g. CHR_01 39, WOR_21 37, SAL_03 36) → shortened and re-validated OK; worker-c `DENOM_024` `GOD_01` failed the certainty cap (Certain with only a secondary source) → certainty lowered/re-validated OK. Root dry-run then passed all 16 and the 16 quick saves succeeded first try (0 rejected).
- **Retries / rejections at tool level:** worker-b `DENOM_022` apply_patch hunk mismatch (retried OK); worker-b compress summary 20,914 > 20,000 chars rejected; worker-d compress had 1 of 4 entries missing a summary (retried); root README apply_patch hunk mismatch (retried). None affected data.
- **Soft warnings:** 47 warnings were printed across the 16 quick-save outputs (per denom 2,3,4,4,2,4,4,2,3,2,3,3,2,3,2,4). Only counts are available: their texts are not persisted in the checklist/session data. They were warnings, not blocking errors.

Per-denomination quality table:

| Denom | Sourced-only rows | Inferred-only rows | Non-inferred refs (primary / secondary / contested) | Citations recorded |
|---|---|---|---|---|
| DENOM_016 | 6 | 24 | 10 / 0 / 0 | 34 |
| DENOM_017 | 9 | 21 | 17 / 2 / 0 | 40 |
| DENOM_018 | 9 | 21 | 10 / 1 / 0 | 32 |
| DENOM_019 | 4 | 26 | 3 / 3 / 0 | 32 |
| DENOM_020 | 3 | 27 | 5 / 1 / 0 | 33 |
| DENOM_021 | 3 | 27 | 4 / 1 / 0 | 32 |
| DENOM_022 | 3 | 27 | 3 / 0 / 0 | 30 |
| DENOM_023 | 3 | 27 | 1 / 3 / 0 | 31 |
| DENOM_024 | 15 | 15 | 2 / 15 / 0 | 32 |
| DENOM_025 | 7 | 23 | 8 / 1 / 0 | 32 |
| DENOM_026 | 10 | 20 | 10 / 8 / 0 | 38 |
| DENOM_027 | 6 | 24 | 5 / 5 / 0 | 34 |
| DENOM_028 | 9 | 21 | 9 / 2 / 0 | 32 |
| DENOM_029 | 6 | 24 | 8 / 0 / 0 | 32 |
| DENOM_030 | 12 | 18 | 10 / 10 / 1 | 39 |
| DENOM_031 | 7 | 23 | 12 / 0 / 0 | 35 |
| **Total** | **112** | **368** | **117 / 52 / 1** | **538** |

## 5. Efficiency comparison

Formula: `ratio = measured per-denom value / baseline per-denom value` (ratio > 1 means more tokens, i.e. worse). `total = input + output + cacheRead`. Two measured variants: **All-in** = root turn-1 totals ÷16 + worker totals ÷4 (includes coordination, metadata review/apply, pack research, drafting, validation, export, docs); **Worker-only** = 4 drafting subagents only (includes their research, pack writing and self-validation, excludes root). Baselines are the recorded user-supplied numbers, not recomputed here. The 5-denom one-pass baseline was drafting-subagent only.

| Baseline | Baseline per-denom total | Baseline per-denom output | Measured all-in total | All-in / baseline | Measured worker-only total | Worker-only / baseline | All-in output / baseline output |
|---|---|---|---|---|---|---|---|
| v1 | 15,000,000 | 112,900 | 7,472,956.92 | **0.498×** (50.2% lower) | 6,150,750.50 | **0.41×** (59.0% lower) | 0.376× (37.6% of baseline) |
| clean pilot v2 | 3,430,000 | 46,958 | 7,472,956.92 | **2.179×** (-117.9% = **worse** by 117.9%) | 6,150,750.50 | **1.793×** (-79.3%) | 0.904× (90.4% of baseline) |
| 5-denom one-pass (drafting subagent only) | 73,319.60 (366,598 ÷ 5) | 13,144.60 (65,723 ÷ 5) | 7,472,956.92 | **101.923×** | 6,150,750.50 | **83.89×** | 3.231× |

Output-token detail: all-in 42,464.75/denom vs v1 37.6% (62.4% lower), vs pilot 90.4% (9.6% lower), vs one-pass 323.1% (3.23× more); worker-only 35,789.25/denom vs pilot 76.2% (23.8% lower). Steps/denom: all-in 53.75, worker-only 43.81 vs one-pass 0.60 (73× more worker steps per denomination).

**Wall-clock.** One-pass rate = 246.3 s / 5 denoms = 49.26 s per denom → sequential estimate for 16 = **788.16 s**. Measured end-to-end = 1,597.48 s (from root turn-1 start; 1,674.79 s from createdAt). Ratio measured/estimate = 2.03× → **speedup 0.49× (i.e. 2.03× slower than the sequential estimate)**; against the 1,247.18 s worker window it is still 0.63×. Output throughput, however, rose from 266.84 to 425.32 output tokens per wall-second (1.59×), simply from running 5 steps concurrently. So 4-way parallelism did not offset the ~101× higher token cost per denomination.

**Token savings from a larger batch:** none — negative. Going from 5 to 16 denominations raised per-denominator total tokens by **101.9×** all-in (83.9× worker-only) and per-denomination output by **3.23×** all-in (2.72× worker-only). `token savings = false`.

**100× goal vs clean pilot.** Target = 3,430,000 / 100 = **34,300 total tokens/denom**. Measured 7,472,956.92 all-in (217.9× above target) or 6,150,750.50 worker-only (179.3× above target). **Not reached**: measured is 2.18× (all-in) / 1.79× (worker-only) *worse* than the clean pilot; the reduction vs pilot is −117.9% (all-in) and −79.3% (worker-only).

## 6. Findings & recommendation

**What worked.** Validation/apply discipline was clean: 16/16 metadata reviews and 16/16 quick reviews applied with no failed writes; two drafting defects (8 basis-length + 1 certainty-cap) were caught by dry-run and fixed before saving; export passed; DB re-read matched reply files and pack parse exactly. Parallel 4-worker fan-out plus root metadata work gave 425 output tokens/s (1.59× the one-pass throughput) and delivered all 16 in 26.6 min of active wall time.

**What was expensive.** (1) Scale with steps × context: 119.57M total tokens over 860 steps = 139.0K tokens/step; 97.81% is cacheRead. (2) Worker-b (020–023) took 40.34M total (33.7% of everything), 296 steps, 1,247 s — it set the wall-clock. Across workers, total ≈ steps × ~140K; the long tail is simply more research/reading steps per denomination. (3) Output is only 0.57% of tokens; the 100× goal is dominated by context re-reading, not answer length. (4) Context management (compress/decompress) cost 352.7 s person-time (7.2%); waiting 1,031 s of root time is wall-clock slack, not token cost. (5) Root overhead (orientation, metadata review/apply, final verification/docs) was only 17.7% of tokens; cutting tool/process overhead alone cannot reach 34.3K/denom.

**Top 3 concrete optimizations.**
1. **Cut tokens per model step (biggest lever).** 97.8% of the bill is re-read cached context. Keep each denomination's working context minimal — one small evidence pack + compact question sheet, no 100-item rule dumps, no repeated multi-KB tables; move rule digests and long checklists out of context and validate mechanically; avoid 25+ step bookkeeping per denom. Target: at least halve average context per step (≈139K → ≤70K) → projected ~2× total-token reduction (119.6M → ~60M; ~7.5M → ~3.7M/denom). High confidence in direction, medium in magnitude.
2. **Reduce model steps per denomination; prevent one slow worker from carrying a 4-denom tail.** Worker-b had 296 steps vs 104–178 for others. A tight per-denomination checklist (read sources → draft 30 rows → validate → convert → done, targeting ≤25–35 steps/denom instead of 43.8 worker steps/denom) plus rebalancing when one worker lags should cut worker steps ~30–50% and trim the 1,247 s tail toward ~700–850 s. Expected token impact: 119.6M → ~50–70M all-in (still far above 34K/denom).
3. **Batch/scale strategy:** do not scale up this per-denom pattern; 16-denom batch cost per denom 102× the 5-denom one-pass. To approach the 100× goal you need a different pipeline (shared, heavily compressed rule context + compact per-denom work packets + deterministic generation where possible), piloted on 1–2 denominations with token budget alarms per worker (e.g., cap steps/context). Prove on 1 denomination at ≤34.3K total before another batch. Also trim wait/critical path (assign fewer denoms per worker or allow early handoff).

**Confidence & unknowns.** Token, step, tool-call, timing and concurrency numbers are exact from logs (high confidence); allocation per denomination and activity-category seconds are estimates; the quality counts were cross-verified in three places; baselines are taken as supplied; no USD cost or cache price data exists; 47 soft-warning texts are not persisted; the root turn-2 report-request session is excluded.

## 7. Machine-readable output

Files (same folder as this report):
- [Full JSON](2026-12-22-batch11-session-efficiency.json) — keys: `meta`, `totals`, `by_role`, `sessions` (5), `tool_calls_by_name`, `per_denomination` (16), `per_denomination_means`, `wall_clock`, `concurrency`, `activity_categories`, `quality`, `comparisons`, `derived`, `unknowns`, plus `root_turn2_excluded`.
- [Per-denomination CSV](2026-12-22-batch11-session-efficiency-per-denomination.csv) — 16 rows: allocation estimate columns (worker + all-in), steps, wall seconds, quality counts.
- [Per-step CSV](2026-12-22-batch11-session-efficiency-steps.csv) — 860 rows: one row per assistant message/step with usage and durations.

Key formulas/assumptions: `total = input + output + cacheRead` (cacheWrite 0); per-denom worker values = worker session total ÷ 4 (even allocation; no log boundary); all-in per-denom = root turn-1 total ÷ 16 + worker total ÷ 4; end-to-end wall per denom = 1,597.48 ÷ 16 = 99.84 s amortized (worker session wall per denom = duration ÷ 4, mean 207.13 s); average concurrency = Σ interval durations ÷ window; peak concurrency from endpoint sweep; step time = generation + tool wait; activity split by tool-name/keyword heuristic; `ratio = measured / baseline`; 100× target = 3,430,000 ÷ 100 = 34,300 total tokens/denom; sequential wall estimate = 246.3 ÷ 5 × 16 = 788.16 s.

