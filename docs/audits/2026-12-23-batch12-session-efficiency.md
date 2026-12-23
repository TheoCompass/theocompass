# Batch 12 session efficiency report — DENOM_001–004 (metadata + quick answers)

Date: 2026-12-23 (Europe/Paris, CET = UTC+01:00). Scope: root turn 1 plus
the single reviewer subagent for the batch review of metadata and quick-mode
answers for `DENOM_001`–`004`.

**Accounting rule.** A *model step* is one assistant message with a `usage`
object (deduplicated by message id). `totalTokens = inputTokens +
outputTokens + cacheReadTokens + cacheWriteTokens`; `cacheWriteTokens` is 0
on every step. Per-step rows are in the companion CSV and sum exactly to the
totals below. Token counts come from the harness session logs; no USD price
or pricing fields exist in those logs, so no dollar cost is claimed.

Root turn 2 (the request to commit and produce this report) is excluded from
all batch totals: it is self-referential and was still running at snapshot.

## 1. Inventory

| Record | Session ID | Role | First–last event (local) | Steps | Tool calls |
|---|---|---|---|---:|---:|
| Root turn 1 | `session-589ce956-448a-4aa5-9e57-87bcbdb889fd` | root / coordinator | 12:06:57.286 → 12:19:48.730 | 139 | 144 |
| `reviewer-001-004` | `9edaa341-9f41-4045-8311-6b381147f0aa` | drafting subagent, depth 1 | 12:08:01.013 → 12:13:27.850 | 13 | 12 |
| **Batch total** | | | | **152** | **156** |

There was exactly one child (`parentSession` = root session). It handled all
four denominations in one session; there was no separate researcher or
verifier. Root turn 2 had 8 steps / 952,846 total tokens at the first
snapshot, excluded from the figures below.

## 2. How much it cost

### Per-session totals

| Session | Steps | Tool calls | Uncached input | Output | Cache read | Total | Wall s | Generation s | Post-generation wait s |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Root turn 1 | 139 | 144 | 227,439 | 70,224 | 18,451,968 | **18,749,631** | 771.444 | 428.664 | 342.626 |
| Reviewer | 13 | 12 | 56,404 | 92,987 | 1,971,968 | **2,121,359** | 326.837 | 325.739 | 0.952 |
| **Combined** | **152** | **156** | **283,843** | **163,211** | **20,423,936** | **20,870,990** | 1,098.281 person-time | 754.403 | 343.578 |

- **Batch cost = 20,870,990 total tokens** (about 20.87M) across 152 model
  steps. This is roughly **5.22M tokens per denomination** or **174K per
  reviewed quick row** on an even-allocation estimate; there is no
  per-denomination usage boundary in the logs.
- **97.86%** of total tokens are cache reads (20,423,936). Uncached input is
  1.36% and output 0.78%. Prompt cache hit rate: **98.78% root**, **97.22%
  reviewer**, **98.63% combined**. Total tokens ≈ **127.9×** output tokens.
- The root account is **89.84%** of tokens; the reviewer is **10.16%**. Yet
  the reviewer produced **56.97%** of output tokens versus root's 43.03%.
- Average total tokens per step: **137,309** (root 134,889; reviewer 163,181).
  The first step already billed **90,652** tokens at root and **90,937** at
  reviewer. Most of the cost is therefore context re-read per step, not the
  final answer or the visible tool commands.
- Root wall from session creation to turn end: 812.759 s; active turn-1
  window 771.444 s (12.86 min). Root created at 12:06:15.971, first model
  step 12:06:59.257.

### ACP proxy cache/fold snapshot

The cache ledger read at the start of turn 2 (140 requests; it may include
the first turn-2 request) reports a complementary proxy view:

| Metric | Value |
|---|---:|
| Input / cached / hit | 18.79M / 18.56M / 98.8% |
| Output | 70.6K |
| Misses: new content / compression re-pay / unattributed | 166.4K / 49.4K / 12.8K |
| Folds | 21 (17 paid back, 4 not yet paid back at snapshot) |
| Gross saved / repay cost / summary cost / net saved | 9.28M / 49.4K / 4.1K / **+9.22M** |
| Body-stability classes across 139 settled pairs | 1 head, 7 mid-history, 131 tail params/notes |
| Missed samples within 30 s of an aborted stream | 85 |

This is proxy-level data and is not added to the log-derived totals above.
It shows caching and context folding were highly effective: the 21 folds
removed about 9.28M cached-prompt tokens for ~53.5K tokens of fold and
summary cost, and 17 of 21 had already paid back before the snapshot.

## 3. Where the root's 18.75M went

The reviewer was spawned at 12:08:00.998 and finished at 12:13:27.850. Root
work splits cleanly around that interval:

| Root phase | Assistant steps | Total tokens | Output tokens | Share of whole batch |
|---|---:|---:|---:|---:|
| Setup and spawn preparation (1–22) | 22 | 2,479,655 | 8,896 | 11.88% |
| Overlap while reviewer ran (23–33) | 11 | 1,579,540 | 3,814 | 7.57% |
| Validate reply, fix errors, reset (34–41) | 8 | 1,293,914 | 6,697 | 6.20% |
| Upgrade packs, normalise reply, descriptions, re-check (42–78) | 37 | 5,026,409 | 21,200 | 24.08% |
| Apply, metadata recovery, verify, export, report (79–137) | 59 | 8,146,637 | 28,472 | 39.03% |
| Cleanup and final answer (138–139) | 2 | 223,476 | 1,145 | 1.07% |
| Reviewer subagent | 13 | 2,121,359 | 92,987 | 10.16% |
| **Total** | **152** | **20,870,990** | **163,211** | **100%** |

**Root after the reviewer returned: 106 steps and 14,690,436 tokens — 70.4%
of the whole batch.** Root before the reviewer finished (setup + overlap)
was 33 steps and 4,059,195 tokens (19.5%), more than the 2.12M spent by the
reviewer drafting all 120 rows.

### Wall-clock phases

| Root wall phase | Seconds | Share of 771.44 s |
|---|---:|---:|
| Turn start → reviewer created | 63.712 | 8.26% |
| Reviewer active (root mostly waiting) | 326.852 | 42.37% |
| Reviewer finished → root turn 1 end | 380.880 | 49.37% |

- Root spent **296.37 s in `wait_agent`** (38.4% of its wall) while the
  reviewer ran; the reviewer's entire active window fits inside root's turn.
- Root generation time is 428.66 s (55.6% of wall); tool wait is 342.63 s
  (44.4%). The second-largest root tool after waiting is `bash`: 42.24 s
  across 130 calls. All other tools are sub-second in total.
- Reviewer generation is 325.74 s of its 326.84 s wall (99.7%); tools took
  0.69 s total. It was almost entirely model-generation bound.
- Combined person-time across the two sessions is 1,098.28 s; critical-path
  wall is root's 771.44 s. Parallelism only overlapped the reviewer's 326.8 s
  window; the tail was serial root processing.

## 4. Tools and output volume

Root turn-1 tools: `bash` 130, `compress` 4, `wait_agent` 2, and one each of
`apply_patch`, `list_agents`, `mnemon_document_search`, `read`, `subagent`,
`tc_authoring_batch_begin`, `tc_authoring_batch_get`,
`validate_theocompass_csv`. This is an exploration/scripting session: only
one `read` tool call versus 130 shell calls.

Reviewer tools: `read` 2, `bash` 8, `write` 1, `edit` 1. Its two large reads
returned 63,266 chars of the 62KB review prompt and its validation commands
produced another 29,628 chars; the drafted reply itself was the big output.

**Tool-output volume is a root bottleneck.** Root received **505,705 result
characters** (bash alone 491,010). The top 10 results alone account for
**156,824 chars (31.0%)**:

| Step | Result chars | Tool duration s | What it pulled in |
|---:|---:|---:|---|
| 6 | 33,412 | 0.172 | Preview of the four old evidence packs |
| 46 | 18,085 | 0.034 | Old pack layout and parser expectations |
| 27 | 15,791 | 0.022 | DENOM_001 source audit record |
| 28 | 15,574 | 0.025 | Applied changes in that audit |
| 36 | 13,647 | 0.127 | DENOM_001 pack format and source strengths |
| 15 | 13,250 | 0.020 | review-batch validation and apply logic |
| 58 | 11,986 | 0.131 | Current answers for flagged rows |
| 49 | 11,894 | 0.024 | Prompt generation and validation logic |
| 16 | 11,761 | 0.019 | Remainder of review-batch script |
| 20 | 11,424 | 0.019 | Review-batch report and apply section |

Context grew from a first-step total of 90,652 to a peak prompt of 170,369
tokens at root, and from 90,937 to 215,411 at the reviewer. Root's average
prompt was 134,384 tokens; the ~90K starting floor is roughly two-thirds of
that. The three successful folds pulled root back from roughly 167K→101K,
169K→105K, and 170K→111K, so compression contained growth but could not
remove the per-step floor.

### Output is concentrated in the reviewer

Reviewer output: 92,987 tokens over 13 steps (7,153/step). Two steps dominate:

- **Step 8 (`write` reply file): 65,212 output tokens, 195.4 s generation.**
  That one step is **70.1% of reviewer output**, **40.0% of all output**, and
  **59.8% of reviewer wall time**.
- Step 5: 16,069 output tokens, 72.1 s generation.

Root's largest output step is only 2,918 tokens (step 135), and root output
is just 505 tokens/step on average. The model spent the bulk of its visible
generation in one huge structured reply; most root steps are short planning
plus tool calls.

## 5. Efficiency findings

### What was efficient

1. **One reviewer for all four denominations.** The child produced the core
   120-row drafted reply in 13 steps for 2.12M tokens (10.16% of batch
   tokens, 57% of output). That is ~530K total tokens per denomination —
   far cheaper than the prior batch's worker-only mean (6.15M/denom).
2. **Caching was very strong.** 20.42M of 20.71M prompt tokens were cache
   reads (98.63% combined). Uncached input plus output is only 447K tokens,
   2.14% of the batch total.
3. **Context folding paid for itself.** ACP reports +9.22M net cached-prompt
   savings for ~53.5K fold+summary tokens; 17/21 folds already paid back.
   Compression was the right response to large tool dumps.
4. **Bulk actions kept tool overhead tiny.** Batch begin/get, validation,
   bulk description write, apply, and export are all sub-second tool calls;
   the cost is almost entirely the number of model steps and their context,
   not tool execution.
5. **Per-denomination cost improved vs batch 11.** See below.

### What was expensive or wasteful

1. **Root step count is the dominant cost, not the drafting.** 139 root
   steps at ~134.9K total tokens/step = 18.75M. Each extra root step is
   worth roughly 135K tokens. Root post-review processing was 106 steps
   (14.69M, 70.4% of the batch). Reading code, upgrading packs, normalising
   the reply, recovering metadata, verifying and writing the audit each
   re-billed a large cached context.
2. **Large exploratory tool dumps inflated context.** 506KB of root tool
   results; top 10 outputs =31%. Whole-script `sed` reads, full audit
   records and raw old-pack previews were useful once but stayed in context
   until compressed. The peak root prompt reached 170K vs a ~90K floor.
3. **Low output per root step, high fixed overhead.** Root averaged only
   505 output tokens per step but paid 134.9K total. Tool outputs and
   verification steps are cheap in output tokens and expensive in cached
   context. A step that only runs a small bash check still costs ~100K+
   tokens.
4. **Serial wall time.** Root waited 296s for the child, then spent 381s
   after the child finished (49.4% of wall). The reviewer's single 65K-output
   write step alone took 195s. Only two sessions were active; there was no
   parallel verification or per-denomination fan-out.
5. **Avoidable retries and scope repair.**
   - The first `compress` call was rejected for malformed range headers and
     retried; that failed step alone cost 168,507 total tokens.
   - The first `review-batch.mjs check` reported 17 errors (certainty caps and
     catalogue IDs), requiring reply normalisation and pack upgrades before
     apply.
   - Sparse save replaced DENOM_001's older combined 127-item quick review
     with the 120 quick targets, dropping its 7 metadata items from that
     file; the 7 metadata fields were then restored as a separate applied
     review. Values were unchanged, but this added detour steps in the
     already largest root phase.
6. **Reviewer output was bursty.** One write step produced 65K output tokens;
   the next largest output was 16K. That one step is the wall-clock critical
   path of the reviewer, though its token cost is still small compared with
   the root's repeated context reads.

## 6. Comparison with batch 11

Baseline: [batch 11 efficiency report](2026-12-22-batch11-session-efficiency.md)
(16 denominations, 5 sessions, 860 steps, 119.57M total tokens). Current
figures are all-in root+reviewer for four denominations, evenly allocated.

| Metric per denomination | Batch 11 (16 denoms) | Batch 12 (4 denoms) | Batch 12 / Batch 11 |
|---|---:|---:|---:|
| All-in total tokens | 7,472,957 | 5,217,748 | **0.698× (−30.2%)** |
| Output tokens | 42,465 | 40,803 | 0.961× (−3.9%) |
| Model steps | 53.75 | 38.00 | **0.707× (−29.3%)** |
| Amortized wall s | 99.84 | 192.86 | **1.932× (slower)** |
| Worker-only total tokens | 6,150,751 | 530,340 | **0.086× (−91.4%)** |

The per-denomination token saving comes from fewer total steps per
denomination (one reviewer instead of four workers, each carrying a full
context), not from cheaper output. Batch 11 ran four workers in parallel
and finished 16 denominations in 26.6 min; batch 12 is cheaper per
denomination but its single reviewer plus long serial root tail is ~1.9×
slower per denomination. The child is dramatically cheaper per denom than
the prior workers, but root overhead (4.69M/denom) is now 90% of all-in
cost.

## 7. Recommendations

1. **Cut root steps first.** Root is 90% of tokens and 139 of 152 steps.
   Turn the repeated post-review sequence (parse reply → upgrade packs →
   normalise IDs → validate → build proposals → dry-run → apply → verify →
   export) into one deterministic script with one command per stage, run
   only when the prior stage passes. Target ≤80 root steps; even removing
   10 steps saves ~1.35M tokens (~6.5% of this batch).
2. **Bound tool output at the source.** Replace whole-file `sed` dumps,
   full old-pack previews and broad SQL dumps with counts, schemas, diffs and
   first/last N rows; cap bash results around a few KB and use targeted reads.
   Cutting the top 10 dumps (31% of tool chars) reduces dynamic context and
   the need for compression. Keep the high-hit cache and folds, which were
   the main efficiency win.
3. **Fix known friction points.** Validate the compress payload before
   sending (168.5K tokens lost to one rejected call); normalise the reviewer
   reply to catalogue IDs mechanically rather than reading source strings
   back through the model; and save metadata items explicitly when the
   quick scope is re-saved so DENOM_001's combined review is not overwritten.
4. **Overlap root prep with reviewer generation for wall time.** Root's
   296s `wait_agent` is idle time while the reviewer runs. Pack upgrades,
   validation-rule checks and export preparations can run during that window;
   that would not reduce token cost but could remove up to ~296s of the
   771s critical path if enough work is independent of the reply.
5. **Keep one reviewer per four denominations for cost; optimize its long
   single reply for speed.** The reviewer is cheap at 2.12M tokens; splitting
   it into more workers would duplicate the ~90K baseline and raise token
   cost. If wall time matters, split the reply write by denomination or
   stream validated sections so one 65K-output step is not a 195s barrier.

## 8. Data delivered

For the price of 20.87M total tokens, 152 steps and 12.86 active minutes:
120 quick rows reviewed and applied (120/120 per denomination implemented
and applied), 431 citation descriptions written (378 real + 53 inferred,
0 missing), and metadata reviews complete for all four (7/7 each, 28 keeps
in the current applied trail; DENOM_001's 7 fields restored as a separate
review). Export and CSV validation passed. Quality outcome is recorded in
[AUTHORING_BATCH_12.md](../AUTHORING_BATCH_12.md).

## 9. Machine-readable output

- [Efficiency JSON](2026-12-23-batch12-session-efficiency.json) — totals,
  derived ratios, per-step phases, tool summaries, top results, ACP cache
  snapshot, batch-11 comparison and per-denomination allocation.
- [Per-step CSV](2026-12-23-batch12-session-efficiency-steps.csv) — 152
  rows (139 root turn-1 + 13 reviewer) with usage, step timing, generation,
  post-generation wait, tool duration and tool names.
- [Per-denomination CSV](2026-12-23-batch12-session-efficiency-per-denomination.csv)
  — four rows, explicitly marked `even_split_estimate`.

**Confidence & unknowns.** Token, step, tool-call and timing figures are
exact from the session logs (high confidence). Per-denomination token and
wall figures are even-split estimates; the single reviewer and root have no
per-denomination boundary. ACP cache/fold numbers are proxy-level and may
include the first turn-2 request. No USD cost is available. Root turn 2 is
excluded and was at 8 steps / 952,846 total tokens at the snapshot used for
this report.
