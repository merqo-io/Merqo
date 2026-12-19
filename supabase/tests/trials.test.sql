begin;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email)
select ('46000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'trial-' || n || '@test.local'
from generate_series(1, 6) n;

select is(merqo.start_trial('46000000-0000-0000-0000-000000000001', 'a@x.test', now() - interval '2 days', null),
  'active', 'a first order two days ago starts an active trial');
select is(merqo.start_trial('46000000-0000-0000-0000-000000000001', 'a@x.test', now() - interval '1 day', null),
  'active', 'starting again is idempotent');
select is((select count(*)::int from merqo.trials where vendor_id = '46000000-0000-0000-0000-000000000001'), 1,
  'the repeat start adds no row');
select is((select first_order_at < now() - interval '1 day 12 hours' from merqo.trials where vendor_id = '46000000-0000-0000-0000-000000000001'), true,
  'the repeat start keeps the first order date');
select is((select ends_at - started_at from merqo.trials where vendor_id = '46000000-0000-0000-0000-000000000001'), interval '30 days',
  'a trial lasts 30 days');
select is(merqo.trial_entitled('46000000-0000-0000-0000-000000000001'), true, 'a running trial is entitled');

select is(merqo.start_trial('46000000-0000-0000-0000-000000000002', 'a@x.test', now(), null),
  'blocked', 'a second account with the same normalised email is blocked');
select is(merqo.trial_entitled('46000000-0000-0000-0000-000000000002'), false, 'a blocked trial has no entitlement');

update merqo.trials set paynow_uen = '201912345A' where vendor_id = '46000000-0000-0000-0000-000000000001';
select is(merqo.start_trial('46000000-0000-0000-0000-000000000003', 'c@x.test', now(), '201912345A'),
  'blocked', 'a matching PayNow/UEN is blocked');
select is(merqo.start_trial('46000000-0000-0000-0000-000000000004', 'd@x.test', now(), '999999999Z'),
  'active', 'a fresh email and UEN starts a trial');
select is(merqo.set_trial_uen('46000000-0000-0000-0000-000000000004', '201912345A'),
  'blocked', 'setting a used UEN afterwards blocks the running trial');
select is(merqo.set_trial_uen('46000000-0000-0000-0000-000000000006', 'x'), null, 'setting a UEN with no trial row does nothing');

select is(merqo.override_trial('46000000-0000-0000-0000-000000000002', 'a@x.test', '46000000-0000-0000-0000-000000000005', 'Same owner, new login', null),
  'overridden', 'an admin override starts the blocked trial');
select is(merqo.trial_entitled('46000000-0000-0000-0000-000000000002'), true, 'an overridden trial is entitled');
select is((select override_reason from merqo.trials where vendor_id = '46000000-0000-0000-0000-000000000002'), 'Same owner, new login',
  'the override keeps its reason');
select throws_ok($$ select merqo.override_trial('46000000-0000-0000-0000-000000000003', 'c@x.test', '46000000-0000-0000-0000-000000000005', '  ', null) $$,
  '22023', null, 'an override needs a reason');

select is(merqo.start_trial('46000000-0000-0000-0000-000000000005', 'e@x.test', now() - interval '40 days', null),
  'ended', 'a first order older than 30 days is already over');
select is(merqo.trial_entitled('46000000-0000-0000-0000-000000000001', now() + interval '31 days'), false,
  'an expired trial falls back to no entitlement');
select is(merqo.trial_entitled('46000000-0000-0000-0000-000000000001', now() + interval '10 days'), true,
  'the same trial is still entitled before it expires');

insert into merqo.products (slug, name, status) values ('qkit', 'qkit', 'live') on conflict do nothing;
insert into merqo.vendor_links (email, product_slug, status) values ('trial-6@test.local', 'qkit', 'active');
select is((select count(*)::int from merqo.trial_candidates(25) where email = 'trial-6@test.local'), 1,
  'a qkit vendor with no trial is a sweep candidate');
select is((select count(*)::int from merqo.trial_candidates(0)), 0, 'the sweep limit is honoured');

-- 0055 trials_due_reminder: window, paid-subscriber exclusion, claim marker
insert into auth.users (id, instance_id, aud, role, email)
select ('46000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rem-' || n || '@test.local'
from generate_series(11, 15) n;
insert into merqo.trials (vendor_id, email_normalized, status, first_order_at, started_at, ends_at)
select ('46000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'rem' || n || '@x.test', 'active',
       now() - interval '27 days', now() - interval '27 days', now() + interval '2 days'
from generate_series(11, 15) n;
insert into merqo.subscriptions (vendor_id, plan_slug, interval, status, current_period_start, current_period_end, renewal_anchor, locked_price_cents, source, cancel_at_period_end)
values
  ('46000000-0000-0000-0000-000000000012', 'loopkit', 'month', 'active', now() - interval '10 days', now() + interval '20 days', now() + interval '20 days', 1490, 'admin_manual', false),
  ('46000000-0000-0000-0000-000000000013', 'loopkit', 'month', 'expired', now() - interval '40 days', now() - interval '10 days', now() - interval '10 days', 1490, 'admin_manual', false),
  ('46000000-0000-0000-0000-000000000014', 'loopkit', 'month', 'active', now() - interval '40 days', now() - interval '3 days', now() - interval '3 days', 1490, 'admin_manual', false),
  ('46000000-0000-0000-0000-000000000015', 'loopkit', 'month', 'active', now() - interval '10 days', now() + interval '20 days', now() + interval '20 days', 1490, 'admin_manual', true);

select is((select count(*)::int from merqo.trials_due_reminder(now() + interval '1 day', now() + interval '3 days') where email = 'rem-11@test.local'), 1,
  'a trial ending in the window with no subscription is due');
select is((select count(*)::int from merqo.trials_due_reminder(now() + interval '1 day', now() + interval '3 days') where email = 'rem-12@test.local'), 0,
  'a vendor with an active paid subscription is not reminded');
select is((select count(*)::int from merqo.trials_due_reminder(now() + interval '1 day', now() + interval '3 days') where email = 'rem-13@test.local'), 1,
  'an expired subscription does not exclude the vendor');
select is((select count(*)::int from merqo.trials_due_reminder(now() + interval '1 day', now() + interval '3 days') where email = 'rem-14@test.local'), 0,
  'a manual subscription inside its 7-day grace still excludes the vendor');
select is((select count(*)::int from merqo.trials_due_reminder(now() + interval '1 day', now() + interval '3 days') where email = 'rem-15@test.local'), 0,
  'an active subscription set to cancel at period end still excludes the vendor before its period ends');
select is((select count(*)::int from merqo.trials_due_reminder(now() + interval '3 days', now() + interval '4 days') where email = 'rem-11@test.local'), 0,
  'a trial outside the window is not due');
update merqo.trials set reminder_sent_at = now() where vendor_id = '46000000-0000-0000-0000-000000000011';
select is((select count(*)::int from merqo.trials_due_reminder(now() + interval '1 day', now() + interval '3 days') where email = 'rem-11@test.local'), 0,
  'a claimed trial is not due again');

-- 0057 PayNow mobile match
insert into auth.users (id, instance_id, aud, role, email)
select ('46000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'mob-' || n || '@test.local'
from generate_series(21, 25) n;

select is(merqo.start_trial('46000000-0000-0000-0000-000000000021', 'm21@x.test', now(), null, '91234567'),
  'active', 'a first vendor with a PayNow mobile starts a trial');
select is(merqo.start_trial('46000000-0000-0000-0000-000000000022', 'm22@x.test', now(), null, '91234567'),
  'blocked', 'a second vendor with the same PayNow mobile is blocked');
select is(merqo.start_trial('46000000-0000-0000-0000-000000000023', 'm23@x.test', now(), null, '98765432'),
  'active', 'a different PayNow mobile starts a trial');
select is(merqo.start_trial('46000000-0000-0000-0000-000000000024', 'm24@x.test', now(), null, null),
  'active', 'a null mobile never matches another null mobile');
select is(merqo.start_trial('46000000-0000-0000-0000-000000000025', 'm25@x.test', now(), '201912345A', null),
  'blocked', 'a UEN passed by the sweep path is blocked by an earlier trial');

update merqo.trials set paynow_mobile = '91234567' where vendor_id = '46000000-0000-0000-0000-000000000024';
select is(merqo.set_trial_uen('46000000-0000-0000-0000-000000000024', 'ZZ99999999'),
  'blocked', 'set_trial_uen re-checks the stored mobile against other trials');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '46000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
select is((select count(*)::int from merqo.trials), 0, 'a vendor reads no trial rows');
select throws_ok($$ select merqo.start_trial('46000000-0000-0000-0000-000000000001', 'a@x.test', now(), null) $$,
  '42501', null, 'a vendor cannot start a trial directly');
select throws_ok($$ select merqo.start_trial('46000000-0000-0000-0000-000000000001', 'a@x.test', now(), null, '91234567') $$,
  '42501', null, 'a vendor cannot start a trial with a mobile directly');
select throws_ok($$ select merqo.trial_already_used('46000000-0000-0000-0000-000000000001', 'a@x.test', null, '91234567') $$,
  '42501', null, 'a vendor cannot call the mobile abuse check');
reset role;

select * from finish();
rollback;
