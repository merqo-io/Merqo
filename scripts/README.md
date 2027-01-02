# scripts

## Purpose

Repo tooling run outside the app: merge-gate scripts and founder-run maintenance scripts.

## Contents

- `check-route-logging.mjs`: fails `pnpm check` when an App Router handler under `src/app/api` is not wrapped in `withLogging()`.
- `check-*.sh`, `check-comments.{mjs,py}`, `duplicate-tests-ts.mjs`, `scan-secrets.sh`, `test-budget.sh`, `smoke.sh`, `generate-sbom.sh`: one merge gate each, run by `lefthook.yml` and `.claude/ci-gates.sh` (`docs/harness.md`). `check-docs.sh` takes project-relative file arguments, on Windows too.
- `gate-baseline.sh`, `gate-baselined.sh`: record findings that predate a gate and fail only new ones.
- `gate-ratchet.sh`: refuses a change that weakens a gate compared with the base branch.
- `lib.sh`, `seeded-files.sh`, `seeded-diff.sh`, `run-verify.sh`: shared helpers for the gates and git hooks.
- `set-coverage-floor.sh`, `remove-harness.sh`: run by hand.

- `check-legal-version-skew.mjs` compares the terms, privacy and pilot legal
  versions at each app's exact locked `@merqo/ui` Git commit. Different UI
  releases are allowed when their legal versions match. It uses the sibling
  `merqo-ui` checkout; fetch missing locked commits before running
  `pnpm check:legal-versions`. A missing commit or mismatched legal version
  exits with an error.

- `staging-migrate.sh` applies `supabase/migrations` to the staging Supabase
  project with psql, one transaction per file. Run it inside
  `postgres:17.6-alpine` with the repo mounted at `/repo` (see
  `docs/STAGING.md`). With no arguments it bootstraps every file and refuses
  if the `merqo` schema already exists; with file arguments it applies only
  those, for the staging-first migration gate.

- `schema-fingerprint.sql` returns one `(schema, kind, name, md5)` row per
  table, column, constraint, index, trigger, policy, function and grant in the
  six kit schemas, with full untruncated names. Read-only; carriage returns are stripped before hashing, so line endings
  are ignored, and function bodies also ignore whole-line `--` comments and
  whitespace; the owner runs it on staging and production.
- `schema-drift-reader-role.sql` creates the read-only `drift_reader` login role
  the hosted drift job connects as. The owner runs it once per Supabase project
  and sets the password separately (`docs/SCHEMA-DRIFT.md`).
- `schema-drift-reader-check.sql` is the CI check that `drift_reader` can read no
  table or column and lists the row-capable functions it can execute.
- `drift-compare.mjs <expected.csv> <actual.csv> [--known <file>]` lists
  objects missing, extra or changed between two fingerprints and exits 1 on
  any. It exits 2 on bad usage or an unreadable fingerprint, including
  duplicate names. `schema-drift-known.txt` is the accepted-drift list it takes
  with `--known`; an entry needs a comment saying why the drift is accepted. Runbook: `docs/SCHEMA-DRIFT.md`.

## Parent

[merqo](../README.md)
