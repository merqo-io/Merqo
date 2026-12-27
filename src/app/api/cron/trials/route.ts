import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runRenewalReminders } from "@/lib/entitlements/renewal-reminder";
import { closeLapsedCancellations } from "@/lib/entitlements/subscription-close";
import { runTrialReminders } from "@/lib/entitlements/trial-reminder";
import { runTrialSweep } from "@/lib/entitlements/trial-start";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Daily Vercel cron: start trials for qkit vendors whose first order has
 *  happened since the last run, then close cancelled subscriptions whose
 *  period ended, then email vendors whose trial ends in 3 days and vendors
 *  whose paid plan can now be renewed. */
export async function GET(request: Request): Promise<Response> {
  if (!authorized(request)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }
  try {
    const sweep = await runTrialSweep();
    // Runs before the reminders so a lapsed cancellation is not counted as paid.
    const canceledAtPeriodEnd = await closeLapsedCancellations().catch(
      (err) => {
        console.error("closing lapsed cancellations failed", err);
        return null;
      },
    );
    // A reminder failure must not turn a finished trial sweep into a 500.
    const reminders = await runTrialReminders().catch((err) => {
      console.error("trial reminders failed", err);
      return { error: "Reminders failed" };
    });
    const renewalReminders = await runRenewalReminders().catch((err) => {
      console.error("renewal reminders failed", err);
      return { error: "Reminders failed" };
    });
    const summary = {
      ...sweep,
      canceledAtPeriodEnd,
      reminders,
      renewalReminders,
    };
    // A skipped reminder run still answers 200, so the log level is what flags it.
    const problem =
      sweep.unavailable > 0 ||
      canceledAtPeriodEnd === null ||
      [reminders, renewalReminders].some(
        (r) => "error" in r || r.failed > 0 || r.skipped !== undefined,
      );
    const log = problem ? console.error : console.warn;
    log("trials cron finished", JSON.stringify(summary));
    return NextResponse.json(summary, { headers: NO_STORE });
  } catch (err) {
    console.error("trials cron failed", err);
    return NextResponse.json(
      { error: "Sweep failed" },
      { status: 500, headers: NO_STORE },
    );
  }
}
