-- Claimed before the trial-end email is sent, so cron re-runs and overlapping
-- runs never send it twice. Cleared again if the send fails.
alter table merqo.trials add column reminder_sent_at timestamptz;

-- Live trials ending in the window with no reminder yet, skipping vendors who
-- already pay (same grant rule as lifecycle.ts subscriptionPhase). The email
-- lives in auth.users, which PostgREST cannot join, hence the function.
create function merqo.trials_due_reminder(p_from timestamptz, p_to timestamptz)
returns table (trial_id uuid, email text, ends_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, u.email::text, t.ends_at
  from merqo.trials t
  join auth.users u on u.id = t.vendor_id
  where t.status in ('active', 'overridden')
    and t.reminder_sent_at is null
    and t.ends_at > p_from
    and t.ends_at <= p_to
    and u.email is not null
    and not exists (
      select 1 from merqo.subscriptions s
      where s.vendor_id = t.vendor_id
        and s.status = 'active'
        and (s.current_period_end > now()
          or (s.source = 'admin_manual'
            and s.current_period_end + interval '7 days' >= now()))
    )
  order by t.ends_at;
$$;

revoke execute on function merqo.trials_due_reminder(timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function merqo.trials_due_reminder(timestamptz, timestamptz)
  to service_role;
