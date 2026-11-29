-- 2027 pricing: Pro (plan qkit) S$19.90/mo, Founders Pro S$14.90/mo, a flat S$14
-- Event Pass for up to 3 days, and Starter retired. Annual stays 10 x monthly,
-- derived in code. Existing subscriptions keep their locked price.

-- Founder price lives on the plan it discounts, so code never hardcodes it.
alter table merqo.plans
  add column founder_monthly_cents integer check (founder_monthly_cents > 0),
  add constraint plans_founder_price_kind check (founder_monthly_cents is null or kind = 'kit');

update merqo.plans set monthly_cents = 1990, founder_monthly_cents = 1490 where slug = 'qkit';

-- Event Pass is a flat price: min and cap are the same figure and nothing is
-- settled by the cup afterwards. per_cup_cents stays at 0 so the public plans
-- payload keeps its shape.
alter table merqo.plans drop constraint plans_per_cup_cents_check;
alter table merqo.plans add constraint plans_per_cup_cents_check check (per_cup_cents >= 0);
alter table merqo.plans add constraint plans_event_pass_flat check (kind <> 'event_pass' or cap_cents = min_cents);
update merqo.plans
  set per_cup_cents = 0, min_cents = 1400, cap_cents = 1400, duration_days = 3
  where slug = 'event_pass';

-- Starter holders move to Pro. A vendor who already holds an active Pro
-- subscription (or pending Pro order) is already covered, so the Starter row is
-- ended instead of duplicated.
update merqo.subscriptions s
  set status = 'canceled', updated_at = now()
  where s.plan_slug = 'starter' and s.status = 'active'
    and exists (select 1 from merqo.subscriptions q
                where q.vendor_id = s.vendor_id and q.plan_slug = 'qkit' and q.status = 'active');
update merqo.subscriptions
  set plan_slug = 'qkit', included_kits = '{qkit,printkit,paykit}', updated_at = now()
  where plan_slug = 'starter';
update merqo.subscriptions set scheduled_plan_slug = 'qkit' where scheduled_plan_slug = 'starter';

update merqo.plan_orders o
  set status = 'cancelled'
  where o.plan_slug = 'starter' and o.status = 'pending'
    and exists (select 1 from merqo.plan_orders q
                where q.vendor_id = o.vendor_id and q.plan_slug = 'qkit' and q.status = 'pending');
update merqo.plan_orders set plan_slug = 'qkit' where plan_slug = 'starter';

delete from merqo.plans where slug = 'starter';
alter table merqo.plans drop constraint plans_kind_check;
alter table merqo.plans add constraint plans_kind_check
  check (kind in ('free', 'kit', 'bundle', 'event_pass'));
