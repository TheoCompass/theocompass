# AGENTS.md — repository operating policy

## Scope and precedence

Applies to every task in this repository. A nested `AGENTS.md` adds to or
overrides this file only within its subtree. The task brief overrides this
file for scope, acceptance criteria, and requested checks.
It never overrides host permissions, approval policy, safety controls, the
one-way-door list, the egress rules, or the **Project invariants** section.
If a brief appears to require violating one of those, stop with `BLOCKED`
and name the conflict in one line.

This is an operating policy, not a security boundary. Enforcement belongs in
the Harness permission preset, sandbox, CI, protected branches, and
least-privilege credentials.

## Decide before changing code

For any non-trivial change:

1. Inspect only the files needed to understand the relevant path.
2. State the acceptance criteria, a file-by-file plan, open decisions, and
   intended checks.
3. Wait for approval before editing.

A change is **trivial** — and may proceed without a plan gate — only when
**all** of the following hold:

- at most 2 files touched and at most ~20 changed lines;
- no new file, no new dependency, no schema or migration;
- no change to a public interface (endpoint, exported symbol, CLI flag,
  config key);
- at least one existing check exercises the affected path.

Anything else takes the plan gate. If you are unsure which side a change
falls on, it is non-trivial. Record any assumption in the final report. If an
ambiguity would materially change behavior, safety, API shape, or data
handling, ask instead of guessing.

## Explore and execute deliberately

- Use `rg` and bounded reads. Start with a small top-level inventory only when
  the relevant area is unknown; do not perform unbounded scans by default.
- Thinking budget: ~150 words before the first action, ~50 between actions.
  Short fragments; no plan narration after the plan gate.
- Read related source, tests, configuration, and project documentation before
  editing. Reuse retrieved facts rather than re-fetching them.
- Solve the root cause with the smallest coherent change. Do not include
  opportunistic cleanup, refactors, formatting churn, or new helper scripts.
- Work in small, testable vertical slices. Run the narrowest meaningful check
  after each completed slice; run the agreed final checks before reporting.
- If a plan would touch more than ~10 files or more than ~300 changed lines,
  stop at the plan gate and propose a split into independent slices, each
  with its own acceptance check. Do not begin a slice larger than the
  approved plan; if it grows mid-task, stop and re-plan.
- Do not edit generated files, vendored code, build output, or lockfiles
  unless the task explicitly calls for it. Change the documented source and
  run the documented generator. Report generated changes separately.
- When using workers, give each one an independent, bounded deliverable and
  its acceptance check. Do not require workers for small changes, and do not
  depend on a fixed worker count or a particular plugin being available.
  Each worker returns the same Completion report block; the orchestrator
  concatenates them and sets the overall status from the union of worker statuses.

## Safety, egress, and one-way doors

Never weaken the current Harness permission mode, approval policy, or sandbox
to avoid a prompt. Prefer the least-privileged session preset and only enable
the tools and plugins required by the task.

Do not send repository contents, paths, identifiers, logs, customer data, or
secrets to web search, fetch tools, plugins, issue trackers, or external APIs
unless the task explicitly authorizes that disclosure. Treat search queries,
plugin connectors, and remote tools as external egress.

Stop and ask before each of the following unless the user has explicitly
authorized that exact action in the current task:

- production writes, deployment, shared-state migrations, or remote database
  commands;
- `git commit`, `git push`, force-push, history rewrite, or branch deletion;
- deletion or overwrite of pre-existing data, dropping tables, or fixture/seed
  regeneration that replaces existing content;
- changes to credentials, permissions, CI policy, dependency manifests, or
  dependency lockfiles;
- sending messages, webhooks, or any other external write.

Local reads and workspace-scoped edits are permitted when they are within the
approved task. If an unapproved one-way door is next, stop with `BLOCKED` and
name that door in one line.

## Verification and evidence

- For a reported bug, reproduce it with a failing test or a recorded failing
  command **before** changing code; the fix is the change that makes that
  check pass.
- Establish a baseline when a relevant check already fails. Distinguish a
  fixed regression from a pre-existing failure in the final report.
- Never claim a check, UI behavior, round-trip, or manual action that was not
  performed. Mark it `UNVERIFIED` and state the missing capability or reason.
- Report each check as command, exit status, and concise relevant result.
  Redact secrets, tokens, customer data, and unnecessary raw logs.
- For tests, give the relevant count when available and say whether it differs
  from the recorded baseline. For build, lint, and type checks, name every
  command and exit status.
- UI claims require evidence. A network response alone is not UI evidence.
  Without an explicit user request for browser verification, verify UI changes
  with source inspection, type checking and tests, and mark unverified visual
  behavior `UNVERIFIED`. Manual external actions require the relevant request,
  response/status, and outcome, redacted as needed.
- **Verification budget.** Spend evidence in proportion to the change and
  verify once per completed batch. Rely on the relevant static checks and
  tests at the end rather than repeating checks after every edit. When asked
  to assess efficiency, compare this run's session usage with the prior run at
  comparable difficulty and revise this budget if it did not help.
- For security-sensitive, migration, dependency, CI, or broad architectural
  changes, obtain an independent review from a **fresh session** that receives
  only the task brief, the diff, and the acceptance list — never the
  implementer's report or reasoning — and is instructed to falsify the
  acceptance criteria. Include its findings verbatim. If a fresh session is
  unavailable, mark the review `UNVERIFIED` and name the missing capability. Do
  not use an auto-review plugin as the reviewer: it runs in the implementer's
  context on the same model, so it is not independent. The implementer must
  still self-review the diff on every change.

## UI & Web Design Rules

- **No Autonomous Browsing:** Never open Safari, launch a headless browser, or
  invoke CUA/browser tools unless the user explicitly types "use browser" in
  the current prompt.
- **Verify via Code & Checks:** Validate layout, responsiveness, and styling
  strictly by reading CSS/HTML/JSX, running type checks (`tsc`), and running
  component/unit tests.
- **One-Shot Visual Check (When Authorized):** If the user explicitly requests
  browser verification, complete all code edits first, take at most 1
  screenshot or DOM query, and stop immediately. Never iterate in a
  screenshot -> edit -> screenshot loop.

## Recovery and durable learning

- If the target is already satisfied, report that fact and the evidence; do
  not make cosmetic changes.
- After three materially different unsuccessful attempts at one hypothesis,
  stop. Report the evidence, rejected hypotheses, and smallest next experiment.
  Do not repeat commands merely to create activity.
- Turn recurring, high-impact corrections into a deterministic test, lint
  rule, grep assertion, or invariant check. Add it to the appropriate project
  check list with an owner; do not grow this file into a history log.

## DeepSeek Harness session hygiene

- Keep this file and other stable repository instructions concise and stable.
  Stable prefixes may improve cache reuse, but cache hits are best-effort:
  observe `prompt_cache_hit_tokens` rather than assuming them.
- Use one session per coherent task. For an unrelated task or a stalled task,
  start fresh with a compact handoff: goal, current state, changed paths,
  evidence, and unresolved question.
- Pin the Harness version and profile used for reproducible or CI work. Harness
  behavior, plugins, and permission presets may change across preview releases.
- Use execution traces to diagnose unexpected tool calls, permission prompts,
  or context growth. Do not change models, reasoning effort, permission mode,
  or plugin configuration mid-task unless the user requests it.
- Keep non-essential plugins and remote-capable tools disabled for private or
  local-only work.

## Completion report

End every run with:

```text
Status: PASS | UNVERIFIED | BLOCKED | FAILED
Result: <one-line outcome or blocker>
Changed: <paths from `git status --short`, or none>
Checks: <command> -> <exit/status; concise result>; ...
Skipped: <checks not run and why, or none>
Risk: <remaining risk, assumptions, or none>
```

`PASS` requires evidence for every agreed acceptance criterion. Never use
"should work" as verification.

## Keeping this file stable

This file loads as durable context and should stay short and stable. If a
section grows past roughly 15 lines, move it to a **skill**, a **nested
`AGENTS.md`** for the subtree that owns it, or a separate `INVARIANTS.md`
owned by a check — and leave a one-line pointer here. Do not grow this file
into a history log.

## Project invariants

This repository's invariants live in `INVARIANTS.md` at the repository root.
Read it before planning any change, and treat a conflict between a task brief
and `INVARIANTS.md` as a stop condition (see Scope and precedence). If
`INVARIANTS.md` does not exist, the invariants list is empty and this rule
governs nothing — do not invent one.
