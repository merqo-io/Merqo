import { NextResponse } from "next/server";
import { z } from "zod";
import { guardBearerRoute } from "@/lib/bearer-guard";
import {
  notifyFounder,
  PRINT_FAILURE_REASONS,
  printFailureAlertText,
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
  // No free-text field, so a print job's customer data cannot reach the alert.
  z.object({
    kind: z.literal("print_failure"),
    kit_slug: kitSlug,
    vendor_id: z.uuid(),
    count: z.number().int().min(1).max(10000),
    reason: z.enum(PRINT_FAILURE_REASONS),
  }),
]);

/**
 * A kit calls this so the founder gets a Telegram alert: after its own
 * successful `submit_support_message` / `submit_vendor_feedback` RPC, in place
 * of the dropped pg_net triggers, or when a vendor's print jobs are failing. It
 * inserts nothing and never takes a destination: `notifyFounder` always sends to the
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
  let alert: string;
  switch (d.kind) {
    case "support":
      alert = supportAlertText(d.category, d.body, d.kit_slug);
      break;
    case "feedback":
      alert = vendorFeedbackAlertText(d.kit_slug, d.nps, d.message);
      break;
    case "print_failure":
      alert = printFailureAlertText(d.kit_slug, d.vendor_id, d.count, d.reason);
      break;
  }

  const sent = await notifyFounder(alert);
  return NextResponse.json({ ok: true, sent });
}
