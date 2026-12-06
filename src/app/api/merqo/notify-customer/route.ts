import { NextResponse } from "next/server";
import { z } from "zod";
import { KIT_ROUTE_MAX } from "@/lib/kit-route-limits";
import { guardBearerRoute } from "@/lib/bearer-guard";
import { createServiceClient } from "@/lib/supabase/server";
import { sendTelegramMessage } from "@/lib/telegram";
import { TELEGRAM_MESSAGE_MAX } from "@/lib/telegram-limits";

export const revalidate = 0;

// notify_ref (qkit's "waiting" flow — a connect-token round already
// minted this exact ref) and phone (loopkit's reuse-only flow — no
// connect-token round ever happened for this event) are mutually
// exclusive lookup modes: exactly one must be present, never both, never
// neither.
// Telegram only renders https URL buttons; http is allowed solely for
// localhost so dev and tests can exercise the path.
const buttonUrlSchema = z
  .string()
  .max(KIT_ROUTE_MAX.buttonUrl)
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return (
      url.protocol === "https:" ||
      (url.protocol === "http:" && url.hostname === "localhost")
    );
  }, "button.url must be https");

const bodySchema = z
  .object({
    vendor_id: z.uuid(),
    message: z.string().min(1).max(TELEGRAM_MESSAGE_MAX),
    notify_ref: z.string().min(1).max(KIT_ROUTE_MAX.notifyRef).optional(),
    phone: z.string().min(1).max(KIT_ROUTE_MAX.phone).optional(),
    button: z
      .object({
        text: z.string().min(1).max(KIT_ROUTE_MAX.buttonText),
        url: buttonUrlSchema,
      })
      .optional(),
  })
  .refine(
    (data) => (data.notify_ref !== undefined) !== (data.phone !== undefined),
    { message: "Exactly one of notify_ref or phone is required" },
  );

/**
 * A kit calls this once its own event (order ready, reward redeemed)
 * happens. Resolves the linked Telegram chat via one of two lookup modes
 * and sends, no-op (still 200) if no customer connection matches — the
 * calling kit's own event must never fail because a customer never
 * connected. Gated by `customerNotifySecretOk`.
 */
export async function POST(request: Request): Promise<Response> {
  const rejected = await guardBearerRoute(request, "notify-customer");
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
  const { vendor_id, message, notify_ref, phone, button } = parsed.data;

  const supabase = await createServiceClient();

  let chatId: number | null = null;
  if (notify_ref !== undefined) {
    // Single-use: the RPC clears pending_notify_ref in the same statement
    // it reads it, so a repeat call with the same ref (or a genuine race)
    // finds no match on the second call.
    const { data, error } = await supabase.rpc("claim_customer_by_notify_ref", {
      p_vendor_id: vendor_id,
      p_notify_ref: notify_ref,
    });
    if (error) {
      console.error(
        "notify-customer: claim_customer_by_notify_ref failed",
        error.message,
      );
      return NextResponse.json({ ok: true, sent: false, delivered: false });
    }
    chatId = data;
  } else {
    // phone is guaranteed defined here — bodySchema's refine enforces
    // exactly one of notify_ref/phone.
    const { data, error } = await supabase.rpc(
      "find_customer_telegram_by_phone",
      { p_vendor_id: vendor_id, p_phone: phone },
    );
    if (error) {
      console.error(
        "notify-customer: find_customer_telegram_by_phone failed",
        error.message,
      );
      return NextResponse.json({ ok: true, sent: false, delivered: false });
    }
    chatId = data;
  }

  if (chatId === null) {
    return NextResponse.json({ ok: true, sent: false, delivered: false });
  }

  const delivered = button
    ? await sendTelegramMessage(chatId, message, button)
    : await sendTelegramMessage(chatId, message);
  return NextResponse.json({ ok: true, sent: true, delivered });
}
