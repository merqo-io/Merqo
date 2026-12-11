-- merqo/supabase/migrations/0054_revoke_public_pg_net_reads.sql
-- Deliberately changes grants on a Supabase-managed schema (net, from pg_net)
-- in the shared project. Supabase grants SELECT on the pg_net queue and
-- response tables, and USAGE on schema net, to PUBLIC. 0029 sends the founder
-- Telegram bot token in the request URL, so any role with a connection (the
-- read-only schema-drift role included) could read the token from
-- net.http_request_queue and the alert text from net._http_response.
--
-- pg_net's own writers are unaffected: net.http_post is SECURITY DEFINER and
-- runs as the extension owner, and the roles that call it keep their explicit
-- grants (postgres, service_role, supabase_functions_admin).

do $$
begin
  if to_regclass('net.http_request_queue') is not null then
    revoke all on table net.http_request_queue from public, anon, authenticated;
  end if;
  if to_regclass('net._http_response') is not null then
    revoke all on table net._http_response from public, anon, authenticated;
  end if;
  if to_regnamespace('net') is not null then
    revoke usage on schema net from public;
  end if;
end
$$;

-- A revoke by a role that does not own the object is a warning, not an error;
-- fail loudly rather than leave the token readable.
do $$
declare
  leftover text;
begin
  select string_agg(format('%s on %s', a.privilege_type, c.oid::regclass), ', ')
  into leftover
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'net'
  cross join lateral aclexplode(c.relacl) a
  where c.relname in ('http_request_queue', '_http_response')
    and a.grantee in (0, 'anon'::regrole, 'authenticated'::regrole);
  if leftover is not null then
    raise exception 'pg_net grants not revoked: %', leftover;
  end if;
  if exists (
    select 1 from pg_namespace n
    cross join lateral aclexplode(n.nspacl) a
    where n.nspname = 'net' and a.grantee = 0
  ) then
    raise exception 'PUBLIC still has USAGE on schema net';
  end if;
end
$$;
