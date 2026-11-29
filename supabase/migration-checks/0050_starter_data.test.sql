-- Data-migration check for 0050. Regular pgTAP suites run after every migration
-- is applied, when no Starter row can exist any more, so this one needs the
-- schema at 0049 first. run-0050.sh applies 0001..0049, then this script seeds
-- Starter rows, applies 0050 and asserts; everything rolls back.
select no_plan();

insert into auth.users (id, instance_id, aud, role, email) values
  ('50000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mig-a@test.local'),
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mig-b@test.local'),
  ('50000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mig-c@test.local'),
  ('50000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mig-d@test.local');

-- A: Starter only, with a downgrade scheduled onto Starter.
-- B: active Starter and an active Pro that is a founder at a higher price.
-- C: an expired Starter. D: Pro sold before paykit joined it.
insert into merqo.subscriptions
  (vendor_id, plan_slug, interval, status, current_period_start, current_period_end, renewal_anchor,
   locked_price_cents, included_kits, founder, founder_until, scheduled_plan_slug)
values
  ('50000000-0000-0000-0000-00000000000a', 'starter', 'month', 'active', now() - interval '5 days', now() + interval '25 days', now() + interval '25 days', 1490, '{qkit,paykit}', false, null, null),
  ('50000000-0000-0000-0000-00000000000a', 'qkit', 'month', 'canceled', now() - interval '90 days', now() - interval '60 days', now() - interval '60 days', 1990, '{qkit,printkit,paykit}', false, null, 'starter'),
  ('50000000-0000-0000-0000-00000000000b', 'starter', 'month', 'active', now() - interval '5 days', now() + interval '25 days', now() + interval '25 days', 1200, '{qkit,paykit}', false, null, null),
  ('50000000-0000-0000-0000-00000000000b', 'qkit', 'month', 'active', now() - interval '5 days', now() + interval '25 days', now() + interval '25 days', 1990, '{qkit,printkit}', true, now() + interval '200 days', null),
  ('50000000-0000-0000-0000-00000000000c', 'starter', 'month', 'expired', now() - interval '90 days', now() - interval '60 days', now() - interval '60 days', 1490, '{qkit,paykit}', false, null, null),
  ('50000000-0000-0000-0000-00000000000d', 'qkit', 'month', 'active', now() - interval '5 days', now() + interval '25 days', now() + interval '25 days', 1600, '{qkit,printkit}', false, null, null);

insert into merqo.plan_orders (vendor_id, plan_slug, amount_cents, status) values
  ('50000000-0000-0000-0000-00000000000a', 'starter', 1490, 'pending'),
  ('50000000-0000-0000-0000-00000000000b', 'starter', 1490, 'pending'),
  ('50000000-0000-0000-0000-00000000000b', 'qkit', 1990, 'pending'),
  ('50000000-0000-0000-0000-00000000000c', 'starter', 1490, 'granted');

insert into merqo.subscription_requests (vendor_id, plan_slug, kind, status) values
  ('50000000-0000-0000-0000-00000000000a', 'starter', 'upgrade', 'pending'),
  ('50000000-0000-0000-0000-00000000000c', 'starter', 'upgrade', 'resolved');

\ir ../migrations/0050_pricing_2027_catalog.sql

select is((select count(*)::int from merqo.plans where slug = 'starter'), 0, 'starter plan is gone');
select is((select count(*)::int from merqo.subscriptions where plan_slug = 'starter' or scheduled_plan_slug = 'starter'), 0, 'no subscription points at starter');
select is((select count(*)::int from merqo.plan_orders where plan_slug = 'starter'), 0, 'no plan order points at starter');
select is((select count(*)::int from merqo.subscription_requests where plan_slug = 'starter'), 0, 'no request points at starter');

select results_eq(
  $$ select plan_slug, status, locked_price_cents, included_kits from merqo.subscriptions
     where vendor_id = '50000000-0000-0000-0000-00000000000a' and status = 'active' $$,
  $$ values ('qkit'::text, 'active'::text, 1490, array['qkit', 'printkit', 'paykit']) $$,
  'a lone Starter becomes Pro at its locked price with all three kits');
select is((select scheduled_plan_slug from merqo.subscriptions
           where vendor_id = '50000000-0000-0000-0000-00000000000a' and status = 'canceled'), 'qkit',
  'a scheduled Starter downgrade is re-pointed at Pro');

select results_eq(
  $$ select plan_slug, status, locked_price_cents, founder, included_kits from merqo.subscriptions
     where vendor_id = '50000000-0000-0000-0000-00000000000b' and status = 'active' $$,
  $$ values ('qkit'::text, 'active'::text, 1200, true, array['qkit', 'printkit', 'paykit']) $$,
  'Starter folded into Pro keeps the lower price, the founder flag and all three kits');
select is((select count(*)::int from merqo.subscriptions
           where vendor_id = '50000000-0000-0000-0000-00000000000b' and status = 'canceled'), 1,
  'the folded Starter row is ended');
select isnt((select founder_until from merqo.subscriptions
             where vendor_id = '50000000-0000-0000-0000-00000000000b' and status = 'active'), null,
  'the founder window survives the fold');

select results_eq(
  $$ select plan_slug, status from merqo.subscriptions where vendor_id = '50000000-0000-0000-0000-00000000000c' $$,
  $$ values ('qkit'::text, 'expired'::text) $$,
  'an expired Starter keeps its status under the Pro plan');
select is((select included_kits from merqo.subscriptions
           where vendor_id = '50000000-0000-0000-0000-00000000000d' and status = 'active'),
  array['qkit', 'printkit', 'paykit'], 'Pro sold before paykit joined it gains paykit');

select results_eq(
  $$ select plan_slug, status from merqo.plan_orders
     where vendor_id = '50000000-0000-0000-0000-00000000000a' $$,
  $$ values ('qkit'::text, 'pending'::text) $$,
  'a pending Starter order becomes a pending Pro order');
select results_eq(
  $$ select plan_slug, status from merqo.plan_orders
     where vendor_id = '50000000-0000-0000-0000-00000000000b' order by status $$,
  $$ values ('qkit'::text, 'cancelled'::text), ('qkit', 'pending') $$,
  'a Starter order beside a pending Pro order is cancelled, not duplicated');
select is((select status from merqo.plan_orders where vendor_id = '50000000-0000-0000-0000-00000000000c'),
  'granted', 'a granted Starter order keeps its status');
select is((select plan_slug from merqo.subscription_requests
           where vendor_id = '50000000-0000-0000-0000-00000000000a'), 'qkit',
  'a pending Starter request is re-pointed at Pro');

select * from finish();
rollback;
