-- Safe to run again, and applied as one transaction.
begin;

-- The period end the vendor was last reminded about, not a sent-at: renewing
-- moves current_period_end, so the next period is due again with no reset.
-- Claimed before the email is sent and cleared if the send fails. Vendors only
-- have select on subscriptions.
alter table merqo.subscriptions
  add column if not exists renewal_reminded_period_end timestamptz;

-- Hand-renewed subscriptions ending inside (p_from, p_to] with no reminder for
-- that end. The caller applies the renewal window and pauses with the same
-- rule the server uses to accept an order. The email lives in auth.users,
-- which PostgREST cannot join, hence the function.
create or replace function merqo.plan_renewals_due(
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  subscription_id uuid,
  vendor_id uuid,
  plan_slug text,
  period_end timestamptz,
  email text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.vendor_id, s.plan_slug, s.current_period_end, u.email::text
  from merqo.subscriptions s
  join merqo.plans p on p.slug = s.plan_slug
  join auth.users u on u.id = s.vendor_id
  where s.status = 'active'
    -- Anything else renews by itself.
    and s.source = 'admin_manual'
    and p.kind in ('kit', 'bundle')
    and not s.cancel_at_period_end
    and s.scheduled_plan_slug is null
    and s.current_period_end > p_from
    and s.current_period_end <= p_to
    and s.renewal_reminded_period_end is distinct from s.current_period_end
    and nullif(u.email, '') is not null
    -- Already paid or saying so: asking again invites a second payment.
    and not exists (
      select 1 from merqo.plan_orders o
      where o.vendor_id = s.vendor_id
        and o.plan_slug = s.plan_slug
        and o.status in ('paid_claimed', 'confirmed')
    )
    -- The vendor asked to leave this plan and the team has not answered yet.
    and not exists (
      select 1 from merqo.subscription_requests r
      where r.vendor_id = s.vendor_id
        and r.plan_slug = s.plan_slug
        and r.kind = 'cancel'
        and r.status = 'pending'
    )
    -- Another plan already covers all of these kits for longer.
    and not exists (
      select 1 from merqo.subscriptions other
      where other.vendor_id = s.vendor_id
        and other.id <> s.id
        and other.status = 'active'
        and other.current_period_end > s.current_period_end
        and other.included_kits @> s.included_kits
    )
  order by s.current_period_end;
$$;

revoke execute on function merqo.plan_renewals_due(timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function merqo.plan_renewals_due(timestamptz, timestamptz)
  to service_role;

commit;
