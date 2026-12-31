import type { createServiceClient } from "@/lib/supabase/server";
import { sendTelegramMessage } from "@/lib/telegram";

export type VendorSendOutcome =
  | { status: "sent" }
  | { status: "not_linked" }
  | { status: "rejected" }
  | { status: "lookup_failed"; error: string };

/**
 * Sends to the chat a vendor has linked. The service client bypasses RLS, so
 * `vendorId` must come from the session or a bearer-gated kit request.
 */
export async function sendToVendorChat(
  supabase: Awaited<ReturnType<typeof createServiceClient>>,
  vendorId: string,
  message: string,
  button?: Parameters<typeof sendTelegramMessage>[2],
): Promise<VendorSendOutcome> {
  const { data, error } = await supabase
    .from("vendor_telegram")
    .select("chat_id")
    .eq("vendor_id", vendorId)
    .maybeSingle();
  if (error) return { status: "lookup_failed", error: error.message };
  if (!data) return { status: "not_linked" };
  const sent = await sendTelegramMessage(data.chat_id, message, button);
  return { status: sent ? "sent" : "rejected" };
}
