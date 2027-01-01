begin;
select plan(9);

insert into auth.users (id, instance_id, aud, role, email)
select ('61000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'income-' || n || '@test.local'
from generate_series(1, 2) n;

insert into merqo.plan_orders (id, vendor_id, plan_slug, amount_cents, status, paykit_transaction_id, confirmed_at) values
  ('61000000-0000-0000-0000-00000000000a', '61000000-0000-0000-0000-000000000001', 'qkit', 1990, 'confirmed',
   '61000000-0000-0000-0000-0000000000ff', '2026-12-31 17:00:00+00'),
  ('61000000-0000-0000-0000-00000000000b', '61000000-0000-0000-0000-000000000002', 'qkit', 1490, 'paid_claimed', null, null);

update merqo.plan_orders set status = 'granted', granted_by = 'callback'
  where id = '61000000-0000-0000-0000-00000000000a';

select results_eq(
  $$ select vendor_id, amount_cents, received_on, method, reference, note, recorded_by
     from merqo.payments where plan_order_id = '61000000-0000-0000-0000-00000000000a' $$,
  $$ values ('61000000-0000-0000-0000-000000000001'::uuid, 1990, '2027-01-01'::date, 'paynow'::text,
             '61000000-0000-0000-0000-0000000000ff'::text, 'Plan order: qkit'::text, null::uuid) $$,
  'a grant records the income on the Singapore day, with no admin');

update merqo.plan_orders set status = 'granted' where id = '61000000-0000-0000-0000-00000000000a';
select is((select count(*)::int from merqo.payments), 1, 'a repeated grant adds nothing');

update merqo.plan_orders set status = 'confirmed' where id = '61000000-0000-0000-0000-00000000000a';
update merqo.plan_orders set status = 'granted' where id = '61000000-0000-0000-0000-00000000000a';
select is((select count(*)::int from merqo.payments), 1, 'a reverted and regranted order adds nothing');

update merqo.plan_orders set status = 'cancelled' where id = '61000000-0000-0000-0000-00000000000b';
select is((select count(*)::int from merqo.payments), 1, 'another status change records nothing');

update merqo.plan_orders
  set status = 'granted', granted_by = 'admin', granted_by_admin_id = '61000000-0000-0000-0000-000000000002'
  where id = '61000000-0000-0000-0000-00000000000b';
select is((select recorded_by from merqo.payments where plan_order_id = '61000000-0000-0000-0000-00000000000b'),
  '61000000-0000-0000-0000-000000000002'::uuid, 'an admin grant records the admin');
select is((select reference from merqo.payments where plan_order_id = '61000000-0000-0000-0000-00000000000b'),
  '61000000-0000-0000-0000-00000000000b', 'with no PayKit id the order id is the reference');
select is((select received_on from merqo.payments where plan_order_id = '61000000-0000-0000-0000-00000000000b'),
  (now() at time zone 'Asia/Singapore')::date, 'with no confirm time the income is dated today');

select throws_ok($$ update merqo.plan_orders set granted_by = 'webhook' $$, '23514', null, 'an unknown actor is rejected');
select ok(not has_function_privilege('authenticated', 'merqo.record_plan_order_payment()', 'execute'),
  'authenticated cannot call the trigger function');

select * from finish();
rollback;
