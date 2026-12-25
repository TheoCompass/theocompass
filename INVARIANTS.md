# INVARIANTS.md — TheoCompass

Repository invariants referenced by `AGENTS.md`. Read before planning any
change. A conflict between a task brief and this file is a stop condition.

- N/A is stored as NULL in the database and rendered as N/A in exports; never 0.
- `shared/rules` is the only rule implementation; consumers do not copy rules.
- Final displayed match percentages (`matches[].matchPercentage`, `familyMatches`, and precomputed `pairwise_overall_*` values) must pass through the shared `calibrateMatchPercentage` helper (`SCORE_CALIBRATION_EXPONENT = 2.1`, `shared/rules/match-calibration.js`). Axis coordinates, certainty/tolerance scores, and per-question distances stay uncalibrated; family matches average member-calibrated percentages and are not calibrated twice.
- Migrations live in `theocompass-api/migrations/`, not the repository root.
- Branch/PR: short-lived branches off `main` (`feat/`, `fix/`, `chore/`), merged via `--no-ff`; no direct pushes to `main`.
- The generated changelog snapshot must match the Git history being shipped.
  After the last product commit, run `npm run changelog` from `frontend/`,
  commit the regenerated `changelog.generated.ts` and
  `changelog-tasks.generated.ts` files as `chore(changelog): …`, and never edit
  them by hand. Do not push or deploy until `npm run build` passes its
  changelog freshness check.
