-- Safe to run again, and applied as one transaction.
begin;

-- One pending order per vendor and plan, checked before anything changes. The
-- rows are left to the operator: one of a pair may already be paid.
do $$
begin
  if exists (
    select 1 from merqo.plan_orders where status = 'pending'
    group by vendor_id, plan_slug having count(*) > 1
  ) then
    raise exception 'merqo.plan_orders has two pending orders for one vendor and plan. Nothing was changed. List them with: select vendor_id, plan_slug, array_agg(id) as order_ids from merqo.plan_orders where status = ''pending'' group by vendor_id, plan_slug having count(*) > 1; Check each order on the admin Plan orders page, cancel the unpaid one, then run this again.';
  end if;
end $$;

-- The start of the period a plan order grants is fixed on the order before the
-- subscription is written, so a retry after a crash reuses it and one payment
-- never buys two periods. Vendors only have select on plan_orders.
alter table merqo.plan_orders add column if not exists period_start timestamptz;

-- Replaces 0052's per-interval index: two tabs ordering monthly and yearly at
-- once must not leave two payable orders.
create unique index if not exists plan_orders_one_pending_plan_idx
  on merqo.plan_orders (vendor_id, plan_slug)
  where status = 'pending';
drop index if exists merqo.plan_orders_one_pending_idx;

-- One grant in progress per vendor and plan: two runs that both read the same
-- period end cannot both fix a start.
create unique index if not exists plan_orders_one_granting_idx
  on merqo.plan_orders (vendor_id, plan_slug)
  where status = 'confirmed' and period_start is not null;

-- No two orders ever pay for the same period, whatever their status, which
-- covers a run that read the subscription before another grant finished.
create unique index if not exists plan_orders_period_start_idx
  on merqo.plan_orders (vendor_id, plan_slug, period_start)
  where period_start is not null;

-- Renewing a founder subscription updates a row that is already this vendor's
-- founder row, which claims nothing new: it must not be refused because the
-- offer has closed or filled since. New claims are still checked.
create or replace function merqo.enforce_founder_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not new.founder then
    return new;
  end if;
  if new.plan_slug not in ('qkit', 'all_access') then
    raise exception 'founder status requires a qkit or all_access subscription' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if old.founder and old.vendor_id = new.vendor_id then
      return new;
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('merqo.founder_cap'));
  if not exists (
       select 1 from merqo.subscriptions s
       where s.founder and s.vendor_id = new.vendor_id and s.id <> new.id) then
    if merqo.founder_offer_closed() then
      raise exception 'founder offer closed' using errcode = '23514';
    end if;
    if (select count(*) from merqo.founder_numbers) >= 20
       and not exists (select 1 from merqo.founder_numbers n where n.vendor_id = new.vendor_id) then
      raise exception 'founder cap of 20 reached' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

commit;
