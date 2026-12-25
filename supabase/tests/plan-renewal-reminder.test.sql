begin;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email)
select ('60000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       case when n = 8 then null else 'renew-' || n || '@test.local' end
from generate_series(1, 17) n;

-- One subscription per vendor, ending in five days unless a case says otherwise.
insert into merqo.subscriptions
  (vendor_id, plan_slug, interval, current_period_start, current_period_end,
   renewal_anchor, locked_price_cents, included_kits)
select ('60000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       'qkit', 'month', now() - interval '25 days',
       case n when 6 then now() - interval '1 day'
              when 7 then now() + interval '20 days'
              else now() + interval '5 days' end,
       now() - interval '25 days', 1600, '{qkit,printkit}'
from generate_series(1, 17) n;

update merqo.subscriptions set status = 'canceled' where vendor_id = '60000000-0000-0000-0000-000000000002';
update merqo.subscriptions set cancel_at_period_end = true where vendor_id = '60000000-0000-0000-0000-000000000003';
update merqo.subscriptions set scheduled_plan_slug = 'all_access' where vendor_id = '60000000-0000-0000-0000-000000000004';
update merqo.subscriptions set source = 'stripe' where vendor_id = '60000000-0000-0000-0000-000000000005';

insert into merqo.plan_orders (vendor_id, plan_slug, amount_cents, status) values
  ('60000000-0000-0000-0000-000000000009', 'qkit', 1600, 'paid_claimed'),
  ('60000000-0000-0000-0000-000000000010', 'qkit', 1600, 'confirmed'),
  ('60000000-0000-0000-0000-000000000011', 'qkit', 1600, 'pending');

insert into merqo.subscription_requests (vendor_id, plan_slug, kind, status) values
  ('60000000-0000-0000-0000-000000000014', 'qkit', 'cancel', 'pending'),
  ('60000000-0000-0000-0000-000000000015', 'qkit', 'cancel', 'resolved'),
  ('60000000-0000-0000-0000-000000000016', 'loopkit', 'cancel', 'pending'),
  ('60000000-0000-0000-0000-000000000017', 'qkit', 'upgrade', 'pending');

insert into merqo.subscriptions
  (vendor_id, plan_slug, interval, current_period_start, current_period_end,
   renewal_anchor, locked_price_cents, included_kits)
values
  ('60000000-0000-0000-0000-000000000012', 'all_access', 'year', now() - interval '25 days',
   now() + interval '300 days', now() - interval '25 days', 36000, '{qkit,printkit,loopkit,paykit,stockkit}'),
  ('60000000-0000-0000-0000-000000000013', 'loopkit', 'year', now() - interval '25 days',
   now() + interval '300 days', now() - interval '25 days', 10000, '{loopkit}');

create temp view due as
  select d.* from merqo.plan_renewals_due(now(), now() + interval '8 days') d
  where d.vendor_id::text like '60000000-%';

select results_eq(
  'select right(vendor_id::text, 2) from due order by 1',
  $$ values ('01'), ('11'), ('13'), ('15'), ('16'), ('17') $$,
  'only hand-renewed, unpaid, uncovered subscriptions with no open cancel request are due');
select is((select email from due where right(vendor_id::text, 2) = '01'),
  'renew-1@test.local', 'the vendor email comes with the row');
select is((select plan_slug from due where right(vendor_id::text, 2) = '01'),
  'qkit', 'so does the plan');
select is((select period_end from due where right(vendor_id::text, 2) = '01'),
  (select current_period_end from merqo.subscriptions where vendor_id = '60000000-0000-0000-0000-000000000001'),
  'and the period end');

update merqo.subscriptions set renewal_reminded_period_end = current_period_end
where vendor_id = '60000000-0000-0000-0000-000000000001';
select is((select count(*)::int from due where right(vendor_id::text, 2) = '01'), 0,
  'a reminded period is not due again');
update merqo.subscriptions set current_period_end = current_period_end + interval '1 day'
where vendor_id = '60000000-0000-0000-0000-000000000001';
select is((select count(*)::int from due where right(vendor_id::text, 2) = '01'), 1,
  'the next period is due with no reset');

select is(has_function_privilege('service_role', 'merqo.plan_renewals_due(timestamptz, timestamptz)', 'execute'),
  true, 'service_role may run it');
select is(has_function_privilege('authenticated', 'merqo.plan_renewals_due(timestamptz, timestamptz)', 'execute'),
  false, 'authenticated may not');
select is(has_function_privilege('anon', 'merqo.plan_renewals_due(timestamptz, timestamptz)', 'execute'),
  false, 'anon may not');
select col_type_is('merqo', 'subscriptions', 'renewal_reminded_period_end', 'timestamp with time zone',
  'the reminded period end is a nullable timestamp');
select col_is_null('merqo', 'subscriptions', 'renewal_reminded_period_end', 'and starts empty');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '60000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
select throws_ok($$ update merqo.subscriptions set renewal_reminded_period_end = now() $$,
  '42501', null, 'a vendor cannot write the reminder column');
select throws_ok($$ select * from merqo.plan_renewals_due(now(), now()) $$,
  '42501', null, 'a vendor cannot list renewals');
reset role;

select * from finish();
rollback;
