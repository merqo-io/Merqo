# Schema drift check

Finds database objects that differ from what the six repos' migrations
create: a function edited by hand in the SQL editor, a policy or grant
changed on one project only, an object that exists in no repo. It covers
the `merqo`, `qkit`, `loopkit`, `paykit`, `stockkit` and `printkit`
schemas, plus policies on `storage.objects`.

Agents never connect to staging or production. The workflow does, through a
read-only role (see "Hosted check"); the manual owner runbook below is the
fallback.

## Hosted check

The `hosted` job of `schema fingerprint` runs on "Run workflow" and every
Monday, never on pull requests. After the expected fingerprint is built it
fingerprints staging and production as the `drift_reader` role, compares each
with `drift-compare.mjs` and the known list, and ends red on drift. The `drift
issue` job then opens (or comments on) one issue labelled `schema-drift` with
each target's output (object names and hashes only) and the run URL. When every
configured target is clean it closes that issue. A target whose secret is not
set is skipped with a notice. A connection or query failure ends the run red
without touching the issue. Actual CSVs are kept 7 days in the
`hosted-fingerprint` artifact.

One-time owner setup:

1. In the SQL editor of **each** project, run `scripts/schema-drift-reader-role.sql`
   (login role, read-only by default, 60s statement timeout, no data grants),
   then `alter role drift_reader password '<long random value>';`.
2. Add two repo secrets, each a Supabase **session pooler** URL, because
   GitHub runners have no IPv6 and the direct host is IPv6-only:
   `STAGING_DB_READONLY_URL` and `PROD_DB_READONLY_URL`, in the form
   `postgresql://drift_reader.<project-ref>:<password>@<region>.pooler.supabase.com:5432/postgres`.
3. Run the "schema fingerprint" workflow once.

Run the workflow again after applying migrations by hand, so the issue
reflects the new state. The `fingerprint` job proves on every change that
`drift_reader` sees byte-identical output to `postgres`, and that the role SQL
is idempotent.

## What drift_reader can and cannot see

It sees schema definitions only: the fingerprint reads `pg_catalog` and
`pg_policies`, which every role can read. It has no table access. The
`fingerprint` job proves this on every change, as `drift_reader` on a local
stack with all six kits' migrations: no table, view, materialized view or
column grants SELECT, and a direct `select` from `merqo.products` is refused
with permission denied.

One caveat Postgres cannot fix per role. New functions are executable by
PUBLIC by default, and some schemas (`public`) grant USAGE to PUBLIC, so a
`SECURITY DEFINER` function there is callable by `drift_reader` and runs with
its owner's rights, whatever the role's grants or read-only mode. Revoking
from `drift_reader` does not remove a PUBLIC grant. CI therefore lists every
function the role can execute that is `SECURITY DEFINER` or returns rows or
sets (outside Supabase-internal schemas) and fails if there is any; today the
list is empty. A failure needs review: `revoke execute ... from public` on the
function, or a deliberate exception in the workflow.
Supabase's own `cron`/`extensions` relations are PUBLIC-selectable by
platform design; CI prints them with whether the role can use their schema, and
does not fail on them. The pg_net tables (`net.http_request_queue`,
`net._http_response`) are different: `0029` puts the founder Telegram bot token
in the request URL, so the queue exposes the token and the response table
exposes alert text. They are PUBLIC-selectable and owned by a Supabase role
that `postgres` cannot revoke from (a migration revoke is a no-op), so CI
fails on them unless the owner accepts the risk by setting the repository
variable `DRIFT_ACCEPT_PG_NET_READ` to `1`. Accepting leaves the token readable
by any role that can connect; the alternative is to stop putting the token in a
`pg_net` URL (for example send the alert from the app) or to rotate the token
on a schedule.
`default_transaction_read_only` on the role is a default the role can
override, so treat it as accident protection, not a barrier.

## Pieces

- `scripts/schema-fingerprint.sql`: one row per object, `(schema, kind, name, md5)`.
  Kinds: `table` (kind and RLS flags), `column` (type,
  nullability, default), `constraint`, `index`, `trigger`, `policy`,
  `function` (`pg_get_functiondef`), `grant` (table privileges per role) and
  `routine_grant` (function privileges per role). Read-only. Carriage returns
  are stripped before hashing, so line-ending differences are not drift.
  Function hashes also ignore whole-line `--` comments and all whitespace, so
  a function applied without its comment lines or with a different layout is
  not drift. Blind spots: whitespace-only changes inside string literals and
  comment-only edits are not detected, and trailing comments (`code -- note`)
  still count because `--` can appear inside a string. Expected and actual
  fingerprints must come from the same version of the script; one taken with
  an older version is not comparable and shows every function as changed.
- `.github/workflows/schema-fingerprint.yml`: on demand and every Monday,
  loads all six repos' `main` migrations into a fresh local Supabase stack in
  the staging order (merqo, QKit, LoopKit, PayKit, StockKit, PrintKit, with
  the StockKit avatar-policy pre-step from `docs/STAGING.md`), runs the
  fingerprint and uploads `expected-fingerprint.csv` as the
  `expected-fingerprint` artifact.
- `scripts/drift-compare.mjs <expected.csv> <actual.csv> [--known <file>]`:
  prints objects missing from the database, extra in it, or changed, and
  exits 1 on any of them, or 2 on bad usage or an unreadable fingerprint
  (such as duplicate names). `--known` takes a list of accepted drift, one
  `schema,kind,name` per line, where a trailing `*` matches a prefix.
- `scripts/schema-drift-reader-role.sql`: creates the read-only `drift_reader` role.
- `scripts/schema-drift-reader-check.sql`: the CI assertions that the role reads no rows and lists the functions it can execute.
- `scripts/schema-drift-known.txt`: the accepted drift list.

## Owner runbook (manual fallback)

1. GitHub, merqo repo, Actions, "schema fingerprint", Run workflow on
   `main`. When it finishes, download the `expected-fingerprint` artifact
   and unzip `expected-fingerprint.csv`.
2. In the Supabase SQL editor of the **staging** project, paste
   `scripts/schema-fingerprint.sql`, run it, and download the result as CSV
   (`staging-fingerprint.csv`). Repeat on **production**
   (`prod-fingerprint.csv`). The query only reads catalogs.
3. From the merqo checkout:

   ```bash
   node scripts/drift-compare.mjs expected-fingerprint.csv prod-fingerprint.csv --known scripts/schema-drift-known.txt
   ```

   and the same with `staging-fingerprint.csv`.

4. "No drift." means the database matches the repos. Otherwise each line
   names an object to fix with a new migration in its kit's repo, or to add
   to the known list with a reason.

Run it after each phase's prod migrations, and before a migration that
replaces a function or policy.

## Known drift

`scripts/schema-drift-known.txt` lists accepted drift. Add an entry there
only with a comment saying why the drift is accepted. Names in the fingerprint
are full signatures (never truncated to 63 bytes), and the compare rejects a
CSV with duplicate names, which means the fingerprint SQL is outdated.

- `qkit,routine_grant,booth_open(p_hours jsonb, p_now timestamp with time zone):service_role`:
  QKit migration 0041 grants EXECUTE on every QKit function that exists when
  it runs. On production `booth_open` already existed then; on a fresh stack
  it is created later (0044/0046), so only production carries the grant.
  Harmless.

The expected side runs migrations as `postgres` on a clean stack. An object
that is the same everywhere but owned or granted differently on a project
shows up as a `grant` or `routine_grant` change; treat it as real drift.
