import { NextResponse } from "next/server";
import { z } from "zod";
import { guardBearerRoute } from "@/lib/bearer-guard";
import {
  notifyFounder,
  supportAlertText,
  vendorFeedbackAlertText,
} from "@/lib/founder-alert";

export const revalidate = 0;

// Caps keep the assembled alert under Telegram's 4096-character limit.
const kitSlug = z.string().min(1).max(64);
const text = z.string().min(1).max(3000);

const bodySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("support"),
    kit_slug: kitSlug,
    category: z.string().min(1).max(64),
    body: text,
  }),
  z.object({
    kind: z.literal("feedback"),
    kit_slug: kitSlug,
    nps: z.number().int().min(0).max(10),
    message: text.nullish(),
  }),
]);

/**
 * A kit calls this after its own successful `submit_support_message` /
 * `submit_vendor_feedback` RPC so the founder gets the Telegram alert the
 * dropped pg_net triggers used to send. It inserts nothing (the RPC already
 * did) and never takes a destination: `notifyFounder` always sends to the
 * env founder chat, and is a no-op when that is unset, so a validated
 * request is always `200`.
 */
export async function POST(request: Request): Promise<Response> {
  const rejected = await guardBearerRoute(request, "notify-founder");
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
  const d = parsed.data;
  const alert =
    d.kind === "support"
      ? supportAlertText(d.category, d.body, d.kit_slug)
      : vendorFeedbackAlertText(d.kit_slug, d.nps, d.message);

  const sent = await notifyFounder(alert);
  return NextResponse.json({ ok: true, sent });
}
