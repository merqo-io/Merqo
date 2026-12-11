-- Run as drift_reader against a database with every kit's migrations applied
-- (the schema-fingerprint workflow). Proves the role sees schema definitions,
-- not rows. Exits non-zero on any violation.

-- Owner decision on the pg_net tables (docs/SCHEMA-DRIFT.md): the workflow
-- passes -v accept_pg_net_read=1 only when the owner has accepted that
-- PUBLIC can read them. Unset or anything else means not accepted.
\if :{?accept_pg_net_read}
\else
\set accept_pg_net_read 0
\endif
select set_config('drift.accept_pg_net_read', :'accept_pg_net_read', false) \g /dev/null

-- (a) No readable relation: no table-, view-, matview- or column-level SELECT.
-- pg_cron and pg_stat_statements relations are PUBLIC-readable by platform
-- design; those are reported, not failed, with whether the schema is usable by
-- the role. pg_net's queue and response tables are reported too but FAIL unless
-- the owner accepted the risk: the queue holds the founder Telegram bot token
-- (in the request URL) and the response table holds the alert text.
do $$
declare
  rel record;
  offenders text;
begin
  for rel in
    select n.nspname, c.relname, has_schema_privilege(n.oid, 'USAGE') as usable
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'v', 'm', 'p', 'f')
      and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
      and n.nspname not like 'pg\_temp\_%'
      and n.nspname in ('auth', 'storage', 'extensions', 'graphql', 'graphql_public', 'realtime',
                        'vault', 'pgsodium', 'pgsodium_masks', '_realtime', 'supabase_functions',
                        'supabase_migrations', 'net', 'pgbouncer', 'cron', 'pgmq', 'pgtle')
      and (has_table_privilege(c.oid, 'SELECT') or has_any_column_privilege(c.oid, 'SELECT'))
    order by 1, 2
  loop
    raise notice 'platform relation selectable by drift_reader: %.% (schema usable: %)',
      rel.nspname, rel.relname, rel.usable;
  end loop;

  select string_agg(format('%I.%I', n.nspname, c.relname), ', ' order by n.nspname, c.relname)
  into offenders
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'v', 'm', 'p', 'f')
    and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
    and n.nspname not like 'pg\_temp\_%'
    and n.nspname not in ('auth', 'storage', 'extensions', 'graphql', 'graphql_public', 'realtime',
                          'vault', 'pgsodium', 'pgsodium_masks', '_realtime', 'supabase_functions',
                          'supabase_migrations', 'pgbouncer', 'cron', 'pgmq', 'pgtle')
    and not (n.nspname = 'net' and current_setting('drift.accept_pg_net_read', true) = '1')
    and (has_table_privilege(c.oid, 'SELECT') or has_any_column_privilege(c.oid, 'SELECT'));
  if offenders is not null then
    raise exception 'drift_reader can SELECT: %', offenders;
  end if;
  if has_schema_privilege('net', 'USAGE')
     and current_setting('drift.accept_pg_net_read', true) is distinct from '1' then
    raise exception 'drift_reader has USAGE on schema net (pg_net)';
  end if;
end
$$;

-- (c) Functions callable by the role that could return rows: SECURITY DEFINER,
-- set-returning or composite-returning. Supabase-internal schemas are excluded.
-- Printed one per line for the workflow to compare with its known list.
select format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)) as fn
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast', 'auth', 'storage',
                        'extensions', 'graphql', 'graphql_public', 'realtime', 'vault',
                        'pgsodium', 'pgsodium_masks', '_realtime', 'supabase_functions',
                        'supabase_migrations', 'net', 'pgbouncer', 'cron', 'pgmq', 'pgtle')
  and has_schema_privilege(n.oid, 'USAGE')
  and has_function_privilege(p.oid, 'EXECUTE')
  and (p.prosecdef or p.proretset or p.prorettype = 'record'::regtype
       or exists (select 1 from pg_type t where t.oid = p.prorettype and t.typtype = 'c'))
order by 1;
