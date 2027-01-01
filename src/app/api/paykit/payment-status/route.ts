import { NextResponse } from "next/server";
import { z } from "zod";
import { paykitCallbackAuthorized } from "@/lib/paykit/callback-auth";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { reconcileFromCallback } from "@/lib/plan-orders/service";
import { clientIp, rateLimit, UNKNOWN_IP } from "@/lib/rate-limit";
import { withLogging } from "@/lib/with-logging";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ order_ref: z.uuid() });

function reply(status: number, body: object): Response {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

/** PayKit calls this when a payment is claimed, undone, declined or confirmed,
 *  and retries on 429 and 5xx. The answer carries nothing about the order. */
export const POST = withLogging(async (request) => {
  if (!planOrdersEnabled()) return reply(404, { error: "Not found" });
  const ip = clientIp(request.headers);
  // Counted before the secret check so guesses are bounded; open on a counter
  // outage because the secret is the gate.
  const allowed = await rateLimit({
    bucket: "bearer:paykit-payment-status",
    key: ip,
    unknownIp: ip === UNKNOWN_IP,
    limit: 300,
    windowSeconds: 60,
    failOpen: true,
  });
  if (!allowed) return reply(429, { error: "Too many requests" });
  if (!paykitCallbackAuthorized(request)) {
    return reply(401, { error: "Unauthorized" });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply(400, { error: "Invalid request body" });
  try {
    const result = await reconcileFromCallback(parsed.data.order_ref);
    return result === "not_found"
      ? reply(404, { error: "Not found" })
      : reply(200, { ok: true });
  } catch (err) {
    console.error("paykit callback failed", parsed.data.order_ref, err);
    return reply(503, { error: "Try again" });
  }
});
