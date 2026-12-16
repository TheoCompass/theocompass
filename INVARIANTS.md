# INVARIANTS.md — TheoCompass

Repository invariants referenced by `AGENTS.md`. Read before planning any
change. A conflict between a task brief and this file is a stop condition.

- N/A is stored as NULL in the database and rendered as N/A in exports; never 0.
- `shared/rules` is the only rule implementation; consumers do not copy rules.
- Migrations live in `theocompass-api/migrations/`, not the repository root.
- Branch/PR: short-lived branches off `main` (`feat/`, `fix/`, `chore/`), merged via `--no-ff`; no direct pushes to `main`.
- The generated changelog snapshot must match the Git history being shipped.
  After the last product commit, run `npm run changelog` from `frontend/`,
  commit the regenerated `changelog.generated.ts` and
  `changelog-tasks.generated.ts` files as `chore(changelog): …`, and never edit
  them by hand. Do not push or deploy until `npm run build` passes its
  changelog freshness check.
