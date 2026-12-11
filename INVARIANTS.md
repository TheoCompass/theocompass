# INVARIANTS.md — TheoCompass

Repository invariants referenced by `AGENTS.md`. Read before planning any
change. A conflict between a task brief and this file is a stop condition.

- N/A is stored as NULL in the database and rendered as N/A in exports; never 0.
- `shared/rules` is the only rule implementation; consumers do not copy rules.
- Migrations live in `theocompass-api/migrations/`, not the repository root.
- Branch/PR: short-lived branches off `main` (`feat/`, `fix/`, `chore/`), merged via `--no-ff`; no direct pushes to `main`.
