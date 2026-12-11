-- Founder alerts moved into the app (src/lib/founder-alert.ts). The 0029
-- triggers put the Telegram bot token in the URL of a pg_net request, and
-- pg_net's request-queue and response tables in the net schema are readable by PUBLIC
-- (Supabase-owned, cannot be revoked), so any database role could read the
-- token while a request was queued. Vault secrets are deliberately left for
-- the owner to delete by hand after rotating the token.

drop trigger if exists support_messages_notify_founder on merqo.support_messages;
drop trigger if exists vendor_feedback_notify_founder on merqo.vendor_feedback;
drop trigger if exists feedback_notify_founder on merqo.feedback;

drop function if exists merqo.trg_notify_founder_support();
drop function if exists merqo.trg_notify_founder_vendor_feedback();
drop function if exists merqo.trg_notify_founder_hub_feedback();
drop function if exists merqo.notify_founder_telegram(text);
