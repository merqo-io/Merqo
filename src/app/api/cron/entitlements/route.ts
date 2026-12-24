import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { reconcileEntitlements } from "@/lib/entitlements/reconcile";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Leaves room under maxDuration for the vendors already being pushed, each of
// which can take two timed-out attempts.
const BUDGET_MS = 40_000;

const NO_STORE = { "Cache-Control": "private, no-store" };

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Daily Vercel cron: re-send the entitlements a kit missed or that have
 *  changed since they were last sent. */
export async function GET(request: Request): Promise<Response> {
  if (!authorized(request)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }
  try {
    const summary = await reconcileEntitlements({ budgetMs: BUDGET_MS });
    const { failed, skipped, remaining } = summary;
    const log = failed + skipped + remaining > 0 ? console.error : console.warn;
    log("entitlements cron finished", JSON.stringify(summary));
    return NextResponse.json(summary, { headers: NO_STORE });
  } catch (err) {
    console.error("entitlements cron failed", err);
    return NextResponse.json(
      { error: "Reconcile failed" },
      { status: 500, headers: NO_STORE },
    );
  }
}
