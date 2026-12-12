-- Read-only login role for the hosted schema-drift check (docs/SCHEMA-DRIFT.md).
-- Run once per Supabase project (staging and production) in the SQL editor;
-- safe to re-run. The role gets no table, schema or function grants: the
-- fingerprint reads only pg_catalog and pg_policies, which every role can read.
--
-- What Postgres can and cannot restrict per role:
--   - Table and view rows: no grant means no SELECT. Unless a table is granted
--     to PUBLIC, the role cannot read it. CI proves this against every table.
--   - Functions: Postgres grants EXECUTE on new functions to PUBLIC by default,
--     and some schemas (public) grant USAGE to PUBLIC. A SECURITY DEFINER
--     function in such a schema is callable by this role and runs with its
--     owner's rights, so read-only mode and the lack of grants do not stop it.
--     "revoke ... from drift_reader" cannot remove a PUBLIC grant, so there is
--     no per-role fix; the schema-fingerprint workflow lists these functions
--     and fails when a new one appears.
--   - default_transaction_read_only is a default the role can override with
--     SET, so it limits accidents rather than a determined holder of the URL.
--
-- The password is deliberately not in this file. After running it, the owner
-- sets one in the same editor:
--   alter role drift_reader password '<long random value>';

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'drift_reader') then
    create role drift_reader login;
  end if;
end
$$;

-- Defaults on the role, so a leaked URL cannot write or hold a connection open.
alter role drift_reader set default_transaction_read_only = on;
alter role drift_reader set statement_timeout = '60s';

-- Resolve nothing outside pg_catalog by default, so an unqualified name cannot
-- land on a function or table in a kit schema.
alter role drift_reader set search_path = pg_catalog;
alter role drift_reader connection limit 3;
