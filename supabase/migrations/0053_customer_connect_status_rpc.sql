-- Read-only check behind POST /api/merqo/customer-connect-status.
-- merqo.customers has no table-level grant to anyone (0018/0019), so the
-- route cannot select from it; it reaches the table through this
-- SECURITY DEFINER function like the other customer Telegram RPCs.
-- Never clears pending_notify_ref: the later ready alert's
-- claim_customer_by_notify_ref still needs it.
create or replace function merqo.customer_telegram_connected(
  p_vendor_id uuid,
  p_notify_ref text
) returns boolean
language sql security definer set search_path = '' as $$
  select exists (
    select 1
    from merqo.customers
    where vendor_id = p_vendor_id
      and pending_notify_ref = p_notify_ref
      and telegram_chat_id is not null
  );
$$;

-- Same gate class as the 0019 functions: the HTTP bearer guard is the only
-- caller check, so anon/authenticated must not reach this over PostgREST.
revoke all on function merqo.customer_telegram_connected(uuid, text) from public, anon, authenticated;
grant execute on function merqo.customer_telegram_connected(uuid, text) to service_role;
