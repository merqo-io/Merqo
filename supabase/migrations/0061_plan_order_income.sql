-- Safe to run again, and applied as one transaction.
begin;

alter table merqo.plan_orders drop constraint if exists plan_orders_granted_by_check;
alter table merqo.plan_orders add constraint plan_orders_granted_by_check
  check (granted_by in ('cron', 'return', 'admin', 'callback'));

alter table merqo.payments add column if not exists plan_order_id uuid
  references merqo.plan_orders(id) on delete set null;

-- One income row per order, however often its status reaches granted.
create unique index if not exists payments_plan_order_id_idx
  on merqo.payments (plan_order_id);

-- In the database so the income is written in the same transaction as the
-- grant, whichever code path records it.
create or replace function merqo.record_plan_order_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into merqo.payments
    (vendor_id, amount_cents, received_on, method, reference, note, recorded_by, plan_order_id)
  values (
    new.vendor_id,
    new.amount_cents,
    (coalesce(new.confirmed_at, now()) at time zone 'Asia/Singapore')::date,
    'paynow',
    coalesce(new.paykit_transaction_id::text, new.id::text),
    'Plan order: ' || new.plan_slug,
    new.granted_by_admin_id,
    new.id
  )
  on conflict (plan_order_id) do nothing;
  return null;
end;
$$;

revoke execute on function merqo.record_plan_order_payment() from public, anon, authenticated;

drop trigger if exists plan_orders_record_payment on merqo.plan_orders;
create trigger plan_orders_record_payment
  after update of status on merqo.plan_orders
  for each row
  when (new.status = 'granted' and old.status is distinct from 'granted')
  execute function merqo.record_plan_order_payment();

commit;
