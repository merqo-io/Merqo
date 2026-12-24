begin;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email)
values ('59000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'orders@test.local');

select hasnt_index('merqo', 'plan_orders', 'plan_orders_one_pending_idx', 'the per-interval pending index is gone');

-- One pending order per vendor and plan, whatever the interval.
insert into merqo.plan_orders (vendor_id, plan_slug, amount_cents, interval)
values ('59000000-0000-0000-0000-000000000001', 'qkit', 1990, 'month');
select throws_ok($$ insert into merqo.plan_orders (vendor_id, plan_slug, amount_cents, interval)
  values ('59000000-0000-0000-0000-000000000001', 'qkit', 19900, 'year') $$,
  '23505', null, 'a second pending order at another interval is refused');
select lives_ok($$ insert into merqo.plan_orders (vendor_id, plan_slug, amount_cents, status)
  values ('59000000-0000-0000-0000-000000000001', 'qkit', 1990, 'cancelled') $$,
  'a closed order sits beside a pending one');

-- One grant in progress per vendor and plan.
select lives_ok($$ insert into merqo.plan_orders (vendor_id, plan_slug, amount_cents, status, period_start)
  values ('59000000-0000-0000-0000-000000000001', 'qkit', 1990, 'confirmed', '2027-01-01') $$,
  'one confirmed order may fix a start');
select throws_ok($$ insert into merqo.plan_orders (vendor_id, plan_slug, amount_cents, status, period_start)
  values ('59000000-0000-0000-0000-000000000001', 'qkit', 1990, 'confirmed', '2027-02-01') $$,
  '23505', null, 'a second confirmed order cannot fix a start');
select lives_ok($$ insert into merqo.plan_orders (vendor_id, plan_slug, amount_cents, status)
  values ('59000000-0000-0000-0000-000000000001', 'qkit', 1990, 'confirmed') $$,
  'a confirmed order without a start is free to wait');

-- No two orders share a period, whatever their status.
select throws_ok($$ insert into merqo.plan_orders (vendor_id, plan_slug, amount_cents, status, period_start)
  values ('59000000-0000-0000-0000-000000000001', 'qkit', 1990, 'granted', '2027-01-01') $$,
  '23505', null, 'a start already held cannot be reused');
select lives_ok($$ insert into merqo.plan_orders (vendor_id, plan_slug, amount_cents, status, period_start)
  values ('59000000-0000-0000-0000-000000000001', 'qkit', 1990, 'granted', '2027-02-01') $$,
  'a granted order with its own start is kept');

select * from finish();
rollback;
