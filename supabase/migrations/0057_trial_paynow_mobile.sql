-- PayKit knows each vendor's PayNow proxy, either a UEN or a mobile number. The
-- sweep now passes it so a repeat trial under a new email still matches.
alter table merqo.trials add column paynow_mobile text;
create index trials_paynow_mobile_idx on merqo.trials (paynow_mobile) where paynow_mobile is not null;

drop function merqo.trial_already_used(uuid, text, text);
create function merqo.trial_already_used(
  p_vendor_id uuid,
  p_email text,
  p_uen text,
  p_mobile text default null
) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from merqo.trials t
    where t.vendor_id is distinct from p_vendor_id
      and t.status <> 'blocked'
      and (t.email_normalized = p_email
           or (p_uen is not null and t.paynow_uen = p_uen)
           or (p_mobile is not null and t.paynow_mobile = p_mobile))
  );
$$;

drop function merqo.start_trial(uuid, text, timestamptz, text);
create function merqo.start_trial(
  p_vendor_id uuid,
  p_email text,
  p_first_order_at timestamptz,
  p_paynow_uen text default null,
  p_paynow_mobile text default null
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ends   timestamptz := p_first_order_at + interval '30 days';
  v_status text;
begin
  perform pg_advisory_xact_lock(hashtext('trial:email:' || p_email));
  if p_paynow_uen is not null then
    perform pg_advisory_xact_lock(hashtext('trial:uen:' || p_paynow_uen));
  end if;
  if p_paynow_mobile is not null then
    perform pg_advisory_xact_lock(hashtext('trial:mobile:' || p_paynow_mobile));
  end if;

  if exists (select 1 from merqo.subscriptions s where s.vendor_id = p_vendor_id) then
    return 'ineligible';
  end if;

  if merqo.trial_already_used(p_vendor_id, p_email, p_paynow_uen, p_paynow_mobile) then
    v_status := 'blocked';
  elsif v_ends <= now() then
    v_status := 'ended';
  else
    v_status := 'active';
  end if;

  insert into merqo.trials
    (vendor_id, email_normalized, paynow_uen, paynow_mobile, status, started_at, ends_at, first_order_at)
  values
    (p_vendor_id, p_email, p_paynow_uen, p_paynow_mobile, v_status, p_first_order_at, v_ends, p_first_order_at)
  on conflict (vendor_id) do nothing;

  return (select t.status from merqo.trials t where t.vendor_id = p_vendor_id);
end;
$$;

revoke execute on function
  merqo.trial_already_used(uuid, text, text, text),
  merqo.start_trial(uuid, text, timestamptz, text, text)
  from public, anon, authenticated;
grant execute on function
  merqo.trial_already_used(uuid, text, text, text),
  merqo.start_trial(uuid, text, timestamptz, text, text)
  to service_role;
