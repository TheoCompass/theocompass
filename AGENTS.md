# AGENTS.md — repository operating policy

## Scope and precedence

Applies to every task in this repository; nested `AGENTS.md` files add rules
for their subtree. The task brief overrides scope, acceptance criteria, and
requested checks, but never host permissions, approval policy, safety
controls, egress rules, or `INVARIANTS.md`. On such a conflict, stop with
`BLOCKED` and name it. This file is policy, not a security boundary;
enforcement belongs in the Harness preset, sandbox, CI, and branch
protection.

## Plan gate

For any non-trivial change: inspect the affected path, state acceptance
criteria, a file-by-file plan, open decisions, and intended checks, then wait
for approval before editing.

A change is trivial only when **all** hold: at most 2 files and ~20 changed
lines; no new file, dependency, schema, migration, public interface, config
key, or generated output; and an existing check exercises the path. If
unsure, it is non-trivial. If the plan grows past it, stop and re-plan.

## Execution

- Read the related source, tests, config, and docs first. Solve the root cause
  with the smallest coherent change; no opportunistic cleanup or refactors.
- Do not edit generated, vendored, build, or lock files unless the task calls
  for it; change the generator's source and run the documented generator.
- Batch verification at the end of each completed slice. For security,
  migration, dependency, CI, or broad architecture changes, obtain an
  independent fresh-session review of only the brief, diff, and acceptance
  criteria; include its findings verbatim. Otherwise mark it `UNVERIFIED`.

## Code comments

Comment the why, not the what. Write a comment only to preserve a non-obvious
invariant, constraint, historical bug, domain/math detail, or required tool
directive. Do not add comments that restate the next line, label a section, or
narrate obvious control flow; use clearer names or structure instead. Never
delete compiler/lint directives or headers required by tests. Remove references
to retired routes, scripts, or layouts. Do not impose a numeric comment budget
or ban words such as TODO, FIXME, or legacy; fixtures and useful history may use
them. `npm run check:comments` enforces the high-confidence stale-reference cases.

## Safety and one-way doors

Never weaken the current permission mode, approval policy, or sandbox. Do not
send repository contents, paths, identifiers, logs, customer data, or secrets
to external tools, search, connectors, or APIs without explicit authorization.
Treat all such transfers as egress.

Stop and ask before each of these unless the current task explicitly
authorizes that exact action:

- production writes, deployment, shared-state migrations, or remote database
  commands;
- `git commit`, `git push`, history rewrite, or branch deletion;
- deleting or overwriting pre-existing data, or regenerating seeds/fixtures
  that replace it;
- changing credentials, permissions, CI policy, dependency manifests, or
  lockfiles;
- sending messages, webhooks, or any other external write.

Local reads and workspace edits within the approved task are allowed.

## Verification and evidence

- Reproduce a reported bug with a failing check before fixing it. Establish a
  baseline when a relevant check already fails; distinguish pre-existing
  failures from regressions.
- Never claim a check or manual action you did not perform; mark it
  `UNVERIFIED` and say why. Report command, exit status, concise result,
  relevant counts, and baseline differences.
- UI claims need browser evidence only when authorized. Without explicit
  browser permission, verify by source inspection, type checks, and tests,
  and mark visual behavior `UNVERIFIED`.

## UI and browser rule

Never open Safari, launch a headless browser, or invoke CUA/browser tools
unless the user explicitly types **"use browser"** in the current prompt.
If authorized, edit first, take at most one screenshot/DOM query, and stop.

## Durable learning and session hygiene

Turn recurring high-impact corrections into a deterministic test, lint rule,
or check wired into the project check list, not into prose history. After
three materially different failed attempts at one hypothesis, stop and report
evidence, rejected hypotheses, and the smallest next experiment. Use one
session per coherent task; do not change model, effort, permission mode, or
plugin configuration mid-task without a request. Keep this file short and
stable; move growing rules to a nested `AGENTS.md`, skill, or `INVARIANTS.md`
owned by a check.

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

`PASS` requires evidence for every agreed acceptance criterion.

## Project invariants

Read `INVARIANTS.md` before planning; a conflict between a task brief and
those invariants is a stop condition.
