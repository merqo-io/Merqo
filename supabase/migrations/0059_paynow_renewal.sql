-- The start of the period a plan order grants is fixed on the order before the
-- subscription is written, so a retry after a crash reuses it and one payment
-- never buys two periods. Vendors only have select on plan_orders.
alter table merqo.plan_orders add column period_start timestamptz;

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
