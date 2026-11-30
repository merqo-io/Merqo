-- A plan order now records the billing interval and whether it was priced and
-- will be granted as a founder subscription. Both are decided server-side when
-- the order is created. Vendors only have select on plan_orders (like
-- amount_cents), so they cannot set either column.
alter table merqo.plan_orders
  add column interval text not null default 'month'
    check (interval in ('month', 'year')),
  add column founder boolean not null default false;

-- A vendor may have one pending order per plan and interval, so switching
-- between monthly and yearly does not reuse the other price.
drop index merqo.plan_orders_one_pending_idx;
create unique index plan_orders_one_pending_idx
  on merqo.plan_orders (vendor_id, plan_slug, interval)
  where status = 'pending';
