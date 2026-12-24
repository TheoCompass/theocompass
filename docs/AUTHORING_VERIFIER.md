# Blind verification workflow (authoring v2)

The drafter of a denomination review never verifies its own high-risk cards alone.
A **fresh-context verifier** receives only the blind packet and returns an
implement / not_implement verdict for every card.

## When to use

After a review's checklist is saved (with sparse proposals) and before applying it,
run the blind verification on the **cards** — items with attention score 7–10 or a
hard rule error. Deterministic-clean listed items are already covered by the rules
gate and are not sent.

## Steps

1. Build the packet from the saved review:

   ```sh
   node plugins/theocompass-authoring/scripts/verifier-packet.mjs \
     denomination-data:quick:DENOM_001
   ```

   Default output: `.theocompass/verifier/<taskKey with colons as underscores>.packet.json`.

2. Start a **fresh session** (no prior review context). Send it only the packet
   JSON. Do not send the review file, the drafter's rationale, attention scores,
   or this conversation. The packet already contains its own instructions.

3. Save the verifier's reply verbatim as a JSON file:

   ```json
   {"verdicts":[{"key":"q:CHR_19:certainty","verdict":"not_implement","reason":"one short sentence"}]}
   ```

   Every packet item must appear exactly once; the reply must be strict JSON
   (extract it from a fenced block if needed).

4. Score the verdicts against the recorded review decisions:

   ```sh
   node plugins/theocompass-authoring/scripts/verifier-packet.mjs \
     denomination-data:quick:DENOM_001 --apply /path/to/verdicts.json
   ```

   The report prints: items, missing/extra verdicts, agreed implement, agreed
   reject, overturned to reject, approved dissent, agreement rate, and every
   override with the verifier's reason. Exit code 1 when verdicts are missing or
   extra.

5. The root reviewer reads each override and decides. A `not_implement` verdict
   on an item the reviewer approved blocks the apply until resolved. Track the
   override rate across the pilot; a 0% override rate on known-bad fixtures means
   the verifier prompt or evidence is wrong.

## What the verifier sees (and does not)

The packet has `taskKey`, `phase`, `scope`, instructions, and `items`:

- `key`, `target`, `label`, `before`, `value`
- `evidence`: the cited sources (`title`, `url` or `inferred: true`, and the
  source `strength` when recorded). For `answer:*:certainty` and
  `answer:*:tolerance` items — which carry no citations of their own — the
  packet attaches the **answer's co-cited evidence** (union of the question's
  `answer_text` / `option_ids` sources, deduplicated). When item sources predate
  the strength column, the CLI completes `strength` from the local D1
  `source_refs` table by citation text.
- **No `certainty_cap` (removed 2026-12-24):** certainty and evidence strength
  are independent under §3.3. The verifier must not reject a certainty merely
  because its evidence is secondary or inferred, or require a stronger source
  class to justify `Certain`. It judges whether the stated certainty is
  reasonable for the stance and the attached evidence, and may flag
  inferred-only `Certain` as a concern rather than an automatic rejection.
  Certainty items still carry the answer's co-cited evidence as context, which
  is not a cap.
- Tolerance is not a citation claim; the verifier accepts the proposed
  tolerance unless it plainly contradicts the breadth/exclusivity of the
  selected answer and its evidence.
- for `answer:*` items: `question` — id, text, and options with their answer
  text and theological label, read from the cached brief (exact slice, falling
  back to the cached full-record brief)

Never present: `rationale`, `score`, `comment`, `decision`, `auto`, `appliedAt`,
attention reasons, or the drafter's conversation. `test/gold.test.mjs` asserts the
packet contains none of the stripped fields.

## Pilot protocol (agreed scope)

- Scope is explicit: `quick` (30 Q answers/stances), `standard` (30 extra), or
  `deep` (65 extra) — never all 125 questions at once. If the user does not name
  a scope for a review, ask; do not default to deep or all.
- Before the pilot: freeze the gold fixtures and record the baseline session
  metrics (`scripts/authoring-metrics.mjs --json`).
- Historical pilot note: the cap described here was later removed (see above).
- First blind run on DENOM_001 (2026-12-22): the original packet had no basis
  for certainty/tolerance items, so the verifier rejected all 11 certainty
  items and the one tolerance item as unsourced (agreement 48.1%). The packet
  was then changed to attach the answer's co-evidence and `certainty_cap`; see
  the re-run numbers in the pilot report.
- During the pilot window: author only the named gold denominations via the v2
  plugin, then score with `scripts/eval-gold.mjs --review <saved review>` and
  measure cost with `scripts/authoring-metrics.mjs --since <pilot start ISO>`.
- Gate: the pilot must clear the agreed improvement bar (≥10× on cost or the
  measured target) before more automation is built; otherwise re-plan.

## Independent verifier: what "independent" means here

The verifier is a separate agent session started from the packet alone. It is not
an auto-review plugin running in the drafter's context and it does not see the
drafter's reasoning. Its verdicts are advisory evidence for the root reviewer's
decision, not an automatic apply.
