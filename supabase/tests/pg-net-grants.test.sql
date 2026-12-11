begin;
select no_plan();

-- drift_reader may not exist locally; the PUBLIC and anon/authenticated ACL
-- entries are what grant it access.
select ok(
  not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'net'
    cross join lateral aclexplode(c.relacl) a
    where c.relname in ('http_request_queue', '_http_response')
      and a.grantee in (0, 'anon'::regrole, 'authenticated'::regrole)
  ),
  'PUBLIC, anon and authenticated hold nothing on the pg_net queue and response tables'
);

select ok(
  not exists (
    select 1 from pg_namespace n cross join lateral aclexplode(n.nspacl) a
    where n.nspname = 'net' and a.grantee = 0
  ),
  'PUBLIC has no USAGE on schema net'
);

-- The founder alert path must still queue a request after the revoke.
select vault.create_secret('test-token', 'telegram_bot_token')
where not exists (select 1 from vault.secrets where name = 'telegram_bot_token');
select vault.create_secret('1', 'merqo_founder_telegram_chat_id')
where not exists (select 1 from vault.secrets where name = 'merqo_founder_telegram_chat_id');

create temp table net_before as select count(*) as n from net.http_request_queue;
select merqo.notify_founder_telegram('pg_net grant test');
select cmp_ok(
  (select count(*) from net.http_request_queue),
  '>',
  (select n from net_before),
  'notify_founder_telegram still queues a pg_net request'
);

select * from finish();
rollback;
