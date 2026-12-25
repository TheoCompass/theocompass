# INVARIANTS.md — TheoCompass

Repository invariants referenced by `AGENTS.md`. Read before planning any
change. A conflict between a task brief and this file is a stop condition.

- N/A is stored as NULL and rendered as N/A; never use 0.
- `shared/rules` is the only rule implementation; consumers do not copy rules.
- Displayed match percentages (`matches[].matchPercentage`, `familyMatches`,
  and precomputed `pairwise_overall_*`) pass through the shared
  `calibrateMatchPercentage` helper. Axis coordinates,
  certainty/tolerance scores, and per-question distances stay uncalibrated;
  family matches average member-calibrated percentages and are never
  calibrated twice.
- Migrations live in `theocompass-api/migrations/`, not the repository root.
- Branch/PR: short-lived branches off `main` (`feat/`, `fix/`, `chore/`),
  merged via `--no-ff`; no direct pushes to `main`.
- After the last product commit, regenerate the changelog from `frontend/`
  with `npm run changelog` and commit both generated files as
  `chore(changelog): …`. Never hand-edit them. `npm run build` must pass its
  freshness check before push or deploy.
