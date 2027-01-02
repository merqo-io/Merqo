# workflows

## Purpose

GitHub Actions CI pipelines: `ci.yml` (harness integrity, merge gates, check, unit
tests, coverage gate, build, smoke, both e2e suites, changelog gate,
README-freshness gate, comment-hygiene gate, db migrations + RLS) and
`security.yml` (gitleaks secret scan, dependency audit — no CodeQL, since
code-scanning upload requires GitHub Advanced Security, unavailable on
this private repo's free tier).

Every job sets `timeout-minutes` (20 for `test`, 15 for `build` and `e2e-admin`,
5 for the keepalive, 10 otherwise). `ci.yml`, `security.yml` and `schema-fingerprint.yml` share a
concurrency group per workflow and PR/ref: a newer PR push cancels the
superseded run, but push runs on `main`/`staging` never cancel.

## Contents

- `ci.yml`: triggers on push to `main`/`staging` and on every PR; every job is
  skipped for the `staging-sync` push to `staging`, which repeats a commit already
  tested on `main`. Jobs: `test`
  ("check + unit": harness integrity, base-branch gate ratchet, the
  `.claude/ci-gates.sh` gates, `pnpm check`, unit tests with coverage and
  changed-line coverage of at least 80%; change size is skipped only for the
  same-repo `staging` to `main` PR); `build` ("build (next build)": build,
  bundle budget and smoke, with a fixed fake Server Actions key so the measured
  size is stable); `e2e` ("e2e (public smoke)"); `e2e-admin` ("e2e (admin
  interaction)", against a real local Supabase instance); `changelog` (PR-only,
  `skip-changelog` bypass); `readme-freshness` (PR-only, CHANGELOG.md exempt,
  `skip-readme-check` bypass); `comment-hygiene` (PR-only,
  `skip-comment-check` bypass); `db` ("db (migrations + pgTAP RLS)").
- `security.yml` — gitleaks secret scan + the fail-closed `ci-gates.sh deps` dependency audit, triggered on push
  to `main`, every PR, and a weekly cron.
  The gitleaks job installs the pinned release binary and checks its SHA-256, because gitleaks-action needs a paid license on organization-owned repos. It scans the PR commits, or the pushed range on `main`.
- `staging-sync.yml`: on push to `main` (or a manual run), fast-forwards the
  `staging` branch to `main` after a `staging` -> `main` promotion (merge commit).
  Fast-forward only: if `staging` has diverged the job fails instead of
  overwriting it. Vercel deploys `staging` from the git push itself. The push uses
  a token from the `merqo-staging-sync` GitHub App (org secrets
  `STAGING_SYNC_APP_ID` and `STAGING_SYNC_APP_PRIVATE_KEY`) because a ruleset
  limits pushes to `staging` to that app; the job itself only has
  `contents: read`.
- `schema-fingerprint.yml`: on demand, weekly and on PRs that touch the
  fingerprint SQL, loads all six repos' migrations into a fresh local Supabase
  stack in staging order and uploads `expected-fingerprint.csv` as an
  artifact for `docs/SCHEMA-DRIFT.md`, and proves the read-only `drift_reader`
  role sees the same output as `postgres` and reads no table rows (it also lists
  the row-capable functions PUBLIC lets it execute). Outside PRs, its `hosted` job
  fingerprints staging and production with the `STAGING_DB_READONLY_URL` and
  `PROD_DB_READONLY_URL` secrets (session pooler URLs; an unset one skips that
  target) and compares them with the known-drift list. Its `report` job, the
  only one with `issues: write`, opens, updates or closes the `schema-drift`
  issue. PRs never connect to a real project.
- `staging-keepalive.yml`: twice a week and on demand, one curl read of
  `merqo.plans` on staging so the free Supabase project does not
  pause. Needs repo variable `STAGING_SUPABASE_URL` and secret
  `STAGING_SUPABASE_PUBLISHABLE_KEY`; see `docs/STAGING.md`.

Every third-party action in both workflows is pinned to a full commit SHA,
not a floating version tag.

## Parent

[.github](../README.md)

The unit suite runs once with coverage. Vitest enforces at least 80% statements, branches, functions and lines over production source.

The three PR-only gates in `ci.yml` (changelog, README freshness, comment hygiene) fail when `origin/<base>` is missing, and read the base branch from `env`.
