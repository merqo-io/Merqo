-- Read-only login role for the hosted schema-drift check (docs/SCHEMA-DRIFT.md).
-- Run once per Supabase project (staging and production) in the SQL editor;
-- safe to re-run. The role gets no table, schema or function grants: the
-- fingerprint reads only pg_catalog and pg_policies, which every role can read.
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
