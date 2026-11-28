import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { reconcileOpenOrders } from "@/lib/plan-orders/service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Daily Vercel cron: check open PayNow plan orders with paykit, grant the
 *  confirmed ones and expire the stale ones. */
export async function GET(request: Request): Promise<Response> {
  if (!planOrdersEnabled()) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: NO_STORE },
    );
  }
  if (!authorized(request)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }
  try {
    return NextResponse.json(await reconcileOpenOrders({ by: "cron" }), {
      headers: NO_STORE,
    });
  } catch (err) {
    console.error("plan orders cron failed", err);
    return NextResponse.json(
      { error: "Sweep failed" },
      { status: 500, headers: NO_STORE },
    );
  }
}
