-- Vendor orders for a plan paid by the owner's PayNow through paykit. The
-- amount is copied from merqo.plans when the order is created so a later price
-- change never alters what an open order asks for. Vendors read their own
-- rows; every write is service role in server code.
create table merqo.plan_orders (
  id                    uuid primary key default gen_random_uuid(),
  vendor_id             uuid not null references auth.users(id) on delete cascade,
  plan_slug             text not null references merqo.plans(slug),
  amount_cents          integer not null check (amount_cents > 0),
  status                text not null default 'pending'
    check (status in ('pending', 'paid_claimed', 'confirmed', 'granted', 'cancelled', 'expired')),
  paykit_transaction_id uuid,
  pay_url               text,
  grant_ref             uuid,
  created_at            timestamptz not null default now(),
  confirmed_at          timestamptz,
  granted_at            timestamptz,
  -- Who triggered the grant. Cron and return have no auth user, and
  -- admin_audit needs one, so the order row is the record of the actor.
  granted_by            text check (granted_by in ('cron', 'return', 'admin')),
  granted_by_admin_id   uuid references auth.users(id) on delete set null,
  -- Set when paykit's answer disagrees with the order (amount or reference).
  problem               text
);

create index plan_orders_vendor_id_idx on merqo.plan_orders (vendor_id);
create index plan_orders_plan_slug_idx on merqo.plan_orders (plan_slug);
create index plan_orders_open_idx on merqo.plan_orders (created_at)
  where status in ('pending', 'paid_claimed', 'confirmed');

-- One pending order per vendor and plan: a second click reuses the first.
create unique index plan_orders_one_pending_idx
  on merqo.plan_orders (vendor_id, plan_slug)
  where status = 'pending';

alter table merqo.plan_orders enable row level security;

create policy plan_orders_select on merqo.plan_orders
  for select to authenticated
  using (
    vendor_id = (select auth.uid())
    or merqo.is_merqo_team((select auth.uid()))
  );

grant select on merqo.plan_orders to authenticated;
grant select, insert, update on merqo.plan_orders to service_role;
