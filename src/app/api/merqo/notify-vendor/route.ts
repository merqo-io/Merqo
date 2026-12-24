import { NextResponse } from "next/server";
import { z } from "zod";
import { guardBearerRoute } from "@/lib/bearer-guard";
import { merqoButtonSchema } from "@/lib/merqo-button";
import { TELEGRAM_MESSAGE_MAX } from "@/lib/telegram-limits";
import { createServiceClient } from "@/lib/supabase/server";
import { sendTelegramMessage } from "@/lib/telegram";

export const revalidate = 0;

const bodySchema = z.object({
  vendor_id: z.uuid(),
  message: z.string().min(1).max(TELEGRAM_MESSAGE_MAX),
  button: merqoButtonSchema.optional(),
});

/**
 * A kit calls this once its own vendor-facing event happens (order placed
 * for qkit, reward redeemed for loopkit) to fire a Telegram notification
 * to that vendor — the Phase A2 replacement for each kit's own per-kit
 * vendor-alert bot. Simpler than `notify-customer`: one lookup key
 * (`vendor_id`), no dual mode, nothing to clear (a vendor's link is a
 * standing connection, not a single-use ref). A valid call always gets a
 * 200, so the kit's own event never fails over an alert; `sent` and `reason`
 * tell a kit that wants to retry what happened.
 */
export async function POST(request: Request): Promise<Response> {
  const rejected = await guardBearerRoute(request, "notify-vendor");
  if (rejected) return rejected;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 },
    );
  }
  const { vendor_id, message, button } = parsed.data;

  const supabase = await createServiceClient();
  const { data, error } = await supabase
    .from("vendor_telegram")
    .select("chat_id")
    .eq("vendor_id", vendor_id)
    .maybeSingle();

  if (error) {
    console.error(
      "notify-vendor: vendor_telegram lookup failed",
      error.message,
    );
    return NextResponse.json({
      ok: true,
      sent: false,
      reason: "lookup_failed",
    });
  }
  if (!data) {
    return NextResponse.json({ ok: true, sent: false, reason: "not_linked" });
  }

  const sent = await sendTelegramMessage(data.chat_id, message, button);
  if (!sent) {
    return NextResponse.json({ ok: true, sent: false, reason: "rejected" });
  }
  return NextResponse.json({ ok: true, sent: true });
}
