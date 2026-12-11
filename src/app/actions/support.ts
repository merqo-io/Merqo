"use server";
import { createServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { notifyFounder, supportAlertText } from "@/lib/founder-alert";
import {
  supportMessageSchema,
  type SupportMessageInput,
} from "@/lib/feedback-support-schemas";
import type { ActionResult } from "@merqo/ui/kit-api";

/**
 * File a hub-level help request for the Merqo team to action in /admin — no
 * email. Inserted via the session client (not service-role): the
 * support_messages_self_insert RLS policy is the authorization boundary
 * here, mirroring qkit's own submitSupportMessage.
 */
export async function submitSupportMessageAction(
  input: SupportMessageInput,
): Promise<ActionResult> {
  const parsed = supportMessageSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid message",
    };
  }

  const supabase = await createServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user)
    return { success: false, error: "Please sign in first" };

  // Per user, not per IP: the caller is authenticated. Fails open so a
  // counter outage never blocks someone asking for help.
  const allowed = await rateLimit({
    bucket: "support",
    key: user.id,
    limit: 10,
    windowSeconds: 3600,
    failOpen: true,
  });
  if (!allowed) {
    return { success: false, error: "Too many messages. Try again later." };
  }

  const { error } = await supabase.from("support_messages").insert({
    user_id: user.id,
    category: parsed.data.category,
    body: parsed.data.body,
  });
  if (error) {
    console.error("submitSupportMessageAction failed", error.message);
    return { success: false, error: "Could not send your message" };
  }
  await notifyFounder(supportAlertText(parsed.data.category, parsed.data.body));
  return { success: true };
}
