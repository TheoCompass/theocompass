# Agent Context Audit

Inventory and classification of agent-facing instructions in this repository,
plus the executable checks that now own the mechanically enforceable parts.
The inventory covers root and nested `AGENTS.md`, `INVARIANTS.md`, the four
docs in the audit brief, and every non-test Markdown, YAML and JavaScript file
under `plugins/` (plugin code is included because its exported tool
descriptions, prompts and rule messages are shown to agents). `docs/evidence-packs/*`,
`docs/METHODOLOGY_GUIDE.md` and the human reference guides are not trimmed.

## Agent-facing context loaded directly

| Context | Before bytes | After bytes |
|---|---:|---:|
| `AGENTS.md` | 10,029 | 4,446 |
| `INVARIANTS.md` | 1,373 | 1,141 |
| `theocompass-api/AGENTS.md` (nested, API subtree only) | 1,154 | 606 |
| `docs/DATA_AUTHORING_RULES.md` | 44,670 | 42,179 |
| `plugins/theocompass-authoring/lib/brief.js` (brief + prompt text; 16,701 → 14,657 whole file) | 16,701 | 14,657 |
| `plugins/theocompass-authoring/lib/tools-review.js` (tool descriptions; 17,141 → 13,674 whole file) | 17,141 | 13,674 |
| **Subtotal** | **91,068** | **76,703** |

The six loaded files shrink by 14,365 bytes (15.8%). Across all 61 inventoried
files the total goes from 596,734 to 582,525 bytes (−14,209 B); most unchanged
files are plugin implementations or reference Markdown, not loaded context.

## Phase 1 — classification

Legend: **Codes** = already enforced by TypeScript, `shared/rules/`,
`scripts/check_design_tokens.mjs`, or existing tests; **Prose** = mechanically
enforceable but was not checked; **Judgment** = irreducible judgment/workflow.

### `INVARIANTS.md`

| Invariant | Bucket | Disposition |
|---|---|---|
| `"N/A"` ↔ SQL `NULL`, never `0`/`"0"` | Codes (`shared/rules/authoring.js`, `data-eval`) + Prose | Parsed explicitly in the authoring rule tests and guarded in implementation; kept as the one-line contract because it states intent, not implementation. |
| `shared/rules/` is the single source for rule findings | Judgment (architecture) | Kept concise; duplicated code was deleted rather than mirrored into a check. |
| `calibrateMatchPercentage` is a product/domain constant | Codes + Judgment | Existing tests cover the calculation; the reason for the calibration stays prose. |
| No ad-hoc migrations on existing DBs | Judgment/workflow | Human gate; kept. |
| Features land via `--no-ff` merges | Judgment/workflow | Git workflow; kept as a procedure, not a test. |
| `changelog.generated.ts` is machine-generated | Prose → now Codes | `scripts/test-agent-context.test.mjs` imports canonical headers from the generator and asserts file structure; freshness remains `npm run changelog -- --check`. |

### `docs/DATA_AUTHORING_RULES.md`

| Rule family | Bucket | Disposition |
|---|---|---|
| Order of work, batch sizes, review vs generate, score 0–10, comments, completeness, scope boundaries | Codes (`checklist-rules.js`, `tools-review.js`) + Judgment (review gate) | Workflow prose kept short; card threshold now imported from `SCORE_CARD_MIN` and guarded. Stale threshold/id/status prose removed. |
| §1 wording, option focus, theological labels, plain language | Codes (technical-word detector) + Judgment (editorial tone) | Technical terms and label exclusion are tested; tone guidance kept concise. |
| §1 length limits (answer ≤15 words/≤10 preferred, description ≤35/≤30, label ≤4, region 1–4) | Codes + Prose → now Codes | Guard compares the table with `AUTHORING_LIMITS` and exercises the validators; doc corrected to match preferred = 10. |
| §1 at least two options, mutual exclusivity | Codes (count) + Judgment (exclusivity) | Count exercised by test; exclusivity stays editorial. |
| §2.1 12 axes and their direction, computed meta weights, culture axis | Codes (`shared/rules/axes.js`) + Judgment (culture scoring) | Guard asserts the rulebook table equals `AXIS_KEYS`; direction/culture advice kept. |
| §2.2 scores 0–100/`N/A`, dropped-axis pairing, all-tied axes, operative-claim scoring, spread | Codes (shape/N/A/ties) + Prose → now Codes (tested) + Judgment (claim reading) | Behavioral tests cover zero, positive, N/A and tied axes; operative-claim judgment kept. |
| §2.3 hidden weights 0–100, lower positive weights, single base value, ties, N/A | Codes + Prose → now Codes | Same hidden-validation tests; zero-weight finding covered. |
| §2.4 one card per axis pairing weight and scoring | Codes (`render-checklist.js`, tool schema) + Judgment | Card label/count logic uses `SCORE_CARD_MIN`; guard rejects divergent literals. |
| §3.1 denomination profile: name/founded year/region/members must be numbers, description limit | Codes (tool operations) | Kept only as there is a known data gap (`est_members_global`); no mechanical text check added for a data cleanup not yet authorized. |
| §3.2 one body = one row; split shared families; silence means blank answer and no options; never omit rows | Codes (apply/LWW, silence detection) + Judgment (whether a body holds an answer) | Mechanics exercised by tests; silence-vs-inference distinction kept in prompt (single sentence). |
| §3.3 citation requirements; citations on answers, not certainty/tolerance; silence citations; certainty independent of strength; inferred-only Certain warns | Codes (`authoring-citations.js`, `authoring-scoring.js`) + Prose → now Codes (tested) + Judgment (which source is primary, what is inference) | Citation/silence/label/certainty tests added; `is_inferred` explanation quality remains editorial. |
| §4 authoring/implementation status notes, reference file list, appendix snapshot | Reference data | Kept as reference; not a rule. |

### `plugins/*`

| Plugin / surface | Bucket | Disposition |
|---|---|---|
| `theocompass-authoring`: `tools-review.js`, `brief.js` prompts | Judgment (review workflow) + Codes (schemas, targets, score defaults, citations) | Condensed duplicate field lists into tight contracts; kept judgment guidance (what is a card, what is an inference, certainty vs evidence) and single pointer to §3.3. |
| `theocompass-authoring`: `checklist-rules.js`, `checklist-items.js`, `render-checklist.js`, apply/batch tools | Codes | Rule engine unchanged except shared `SCORE_CARD_MIN`; guard checks doc/prompt alignment. Batching/apply invariants (serial apply, no remote sync) remain short workflow prose. |
| `theocompass-authoring`: README/DETAIL/reference Markdown | Human reference | Not loaded prompts; leave intact. |
| `theocompass-draft`: draft prompt, allow-lists, README | Codes (validation/tool registration) + Judgment (drafting vs reviewing) | Guard exercises topic allow-list behavior; keep the "drafting only, no apply" boundary concise. |
| `theocompass-validator`: CSV/TSV RFC 4180 parser, pairing/schema rules, report text | Codes + Prose → existing `test:data-eval` | No new behavior needed; documented as covered by shared rules and existing validator tests. |
| `theocompass-d1-schema`: read-only queries, limits, redaction | Codes + Prose → existing plugin tests | Guard checks read-only CLI posture; no prompt expansion. |
| `cordis.patch.yml`, plugin manifests | Codes (runtime registration) | Existing plugin tests load the module; no duplicated prose. |

## Phase 2 — executable checks added

`scripts/test-agent-context.test.mjs` (run directly with `node --test`, and via
`npm test` / `npm run check:agent-context` at the root):

1. **Inventory completeness** — every discovered agent-facing file is listed in
   this report; undocumented additions fail.
2. **Committed policy anchors** — root `AGENTS.md` retains plan gate, one-way
   doors, the `"use browser"` rule, completion report and invariants pointer.
3. **Context budgets** — byte ceilings prevent regrowth of the trimmed files.
4. **Length constants vs prose** — rulebook numbers equal `AUTHORING_LIMITS`.
5. **Axis table vs code** — rulebook lists exactly the 12 `AXIS_KEYS`.
6. **Documented rule ids exist** — every `authoring_*` id in the rulebook is a
   real finding id in code.
7. **Card threshold source of truth** — prose uses `SCORE_CARD_MIN`, and the
   renderer/item code contains no stale literal card threshold.
8. **Hidden-axis behavior** — zero weight is an error, a positive weight is
   clean, `"N/A"` is a dropped axis (not zero), all-tied is an error.
9. **Answer length and term behavior** — over-long answers and technical words
   fail; labels are exempt from answer wording limits.
10. **Citation behavior** — uncited answered/silence rows, citations on
    certainty/tolerance, and inferred-only `Certain` are exercised (warning, not
    error).
11. **Changelog structure** — generated files start with canonical headers from
    the builder and retain the expected export shape.
12. **Design-token guard registry** — every baseline rule id is a real rule in
    `scripts/check_design_tokens.mjs` and its file lives under `frontend/app/`.

Existing checks retain ownership: TypeScript, `shared/rules/` unit tests,
plugin `node --test` suites, `data-eval`, and `check_design_tokens.mjs` itself.

## Full inventory

Before values are from `HEAD` at audit start; after values are working-tree
bytes. Line count is newline-terminated lines as reported by `wc -l`.

| File | Before bytes | Before lines | After bytes | After lines |
|---|---:|---:|---:|---:|
| `AGENTS.md` | 10029 | 196 | 4446 | 103 |
| `INVARIANTS.md` | 1373 | 16 | 1141 | 20 |
| `docs/AUTHORING_GUIDE.md` | 47024 | 798 | 47024 | 798 |
| `docs/DATA_AUTHORING_RULES.md` | 44670 | 697 | 42179 | 658 |
| `docs/DESIGN_SYSTEM.md` | 55767 | 827 | 55767 | 827 |
| `docs/DEVELOPER_GUIDE.md` | 111947 | 1474 | 111947 | 1474 |
| `plugins/theocompass-authoring/README.md` | 26003 | 397 | 26003 | 397 |
| `plugins/theocompass-authoring/cordis.patch.yml` | 749 | 17 | 749 | 17 |
| `plugins/theocompass-authoring/index.js` | 514 | 10 | 514 | 10 |
| `plugins/theocompass-authoring/lib/admin-client.js` | 2696 | 68 | 2696 | 68 |
| `plugins/theocompass-authoring/lib/answer-text.js` | 2262 | 78 | 2262 | 78 |
| `plugins/theocompass-authoring/lib/apply-plans.js` | 15351 | 345 | 15351 | 345 |
| `plugins/theocompass-authoring/lib/apply-targets.js` | 4719 | 111 | 4719 | 111 |
| `plugins/theocompass-authoring/lib/apply.js` | 216 | 2 | 216 | 2 |
| `plugins/theocompass-authoring/lib/batch.js` | 4809 | 129 | 4809 | 129 |
| `plugins/theocompass-authoring/lib/brief.js` | 16701 | 147 | 14657 | 145 |
| `plugins/theocompass-authoring/lib/checklist-items.js` | 10238 | 251 | 10267 | 251 |
| `plugins/theocompass-authoring/lib/checklist-rules.js` | 5609 | 133 | 5642 | 134 |
| `plugins/theocompass-authoring/lib/checklist.js` | 76 | 2 | 76 | 2 |
| `plugins/theocompass-authoring/lib/execute.js` | 15618 | 342 | 15618 | 342 |
| `plugins/theocompass-authoring/lib/mode.js` | — | — | 14381 | 238 |
| `plugins/theocompass-authoring/lib/pipeline.js` | 5080 | 118 | 5080 | 118 |
| `plugins/theocompass-authoring/lib/preflight.js` | 6501 | 135 | 6501 | 135 |
| `plugins/theocompass-authoring/lib/render-batch.js` | 4868 | 119 | 4868 | 119 |
| `plugins/theocompass-authoring/lib/render-checklist.js` | 12238 | 246 | 12332 | 247 |
| `plugins/theocompass-authoring/lib/render.js` | 74 | 2 | 74 | 2 |
| `plugins/theocompass-authoring/lib/sparse.js` | 5035 | 127 | 5035 | 127 |
| `plugins/theocompass-authoring/lib/store.js` | 4746 | 126 | 4746 | 126 |
| `plugins/theocompass-authoring/lib/tool-support.js` | 7066 | 140 | 7066 | 140 |
| `plugins/theocompass-authoring/lib/tools-apply.js` | 11808 | 217 | 11808 | 217 |
| `plugins/theocompass-authoring/lib/tools-batch.js` | 15679 | 265 | 15679 | 265 |
| `plugins/theocompass-authoring/lib/tools-review.js` | 17141 | 235 | 13674 | 225 |
| `plugins/theocompass-d1-schema/README.md` | 5274 | 169 | 5274 | 169 |
| `plugins/theocompass-d1-schema/cordis.patch.yml` | 972 | 26 | 972 | 26 |
| `plugins/theocompass-d1-schema/docs/DETAIL.md` | 5240 | 126 | 5240 | 126 |
| `plugins/theocompass-d1-schema/index.js` | 9884 | 284 | 9884 | 284 |
| `plugins/theocompass-d1-schema/lib/config.js` | 1875 | 49 | 1875 | 49 |
| `plugins/theocompass-d1-schema/lib/d1.js` | 5613 | 159 | 5613 | 159 |
| `plugins/theocompass-d1-schema/lib/queries.js` | 4366 | 132 | 4366 | 132 |
| `plugins/theocompass-draft/README.md` | 6102 | 197 | 6102 | 197 |
| `plugins/theocompass-draft/cordis.patch.yml` | 840 | 25 | 840 | 25 |
| `plugins/theocompass-draft/docs/DETAIL.md` | 8789 | 221 | 8789 | 221 |
| `plugins/theocompass-draft/index.js` | 5251 | 163 | 5251 | 163 |
| `plugins/theocompass-draft/lib/draft.js` | 6869 | 162 | 6869 | 162 |
| `plugins/theocompass-draft/lib/llm.js` | 2909 | 82 | 2909 | 82 |
| `plugins/theocompass-draft/lib/route.js` | 2591 | 69 | 2591 | 69 |
| `plugins/theocompass-validator/README.md` | 8708 | 165 | 8708 | 165 |
| `plugins/theocompass-validator/cordis.patch.yml` | 471 | 11 | 471 | 11 |
| `plugins/theocompass-validator/docs/DETAIL.md` | 14048 | 262 | 14048 | 262 |
| `plugins/theocompass-validator/index.js` | 3782 | 81 | 3782 | 81 |
| `plugins/theocompass-validator/lib/csv.js` | 3654 | 147 | 3654 | 147 |
| `plugins/theocompass-validator/lib/report.js` | 2277 | 58 | 2277 | 58 |
| `plugins/theocompass-validator/lib/rules-axes.js` | 1196 | 30 | 1196 | 30 |
| `plugins/theocompass-validator/lib/rules-denominations.js` | 3197 | 85 | 3197 | 85 |
| `plugins/theocompass-validator/lib/rules-findings.js` | 542 | 13 | 542 | 13 |
| `plugins/theocompass-validator/lib/rules-pairing.js` | 3723 | 89 | 3723 | 89 |
| `plugins/theocompass-validator/lib/rules-syntax.js` | 874 | 26 | 874 | 26 |
| `plugins/theocompass-validator/lib/rules.js` | 4788 | 105 | 4788 | 105 |
| `plugins/theocompass-validator/lib/schema.js` | 2913 | 79 | 2913 | 79 |
| `plugins/theocompass-validator/lib/table.js` | 7148 | 207 | 7148 | 207 |
| `plugins/theocompass-validator/lib/validate.js` | 5077 | 153 | 5077 | 153 |
| `theocompass-api/AGENTS.md` | 1154 | 34 | 606 | 11 |
