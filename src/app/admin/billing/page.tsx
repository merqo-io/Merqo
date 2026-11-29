import Link from "next/link";
import { centsToDollarString, formatMoney, sgDayKey } from "@merqo/ui";
import { annualCents } from "@/lib/pricing/calc";
import { loadPlanCatalog } from "@/lib/pricing/catalog";
import { planOrdersEnabled } from "@/lib/plan-orders/flag";
import { requireMerqoTeam } from "@/lib/team";
import {
  getBillingOpensAt,
  getRevenueConfig,
} from "@/lib/entitlements/billing-config";
import {
  listRecentPayments,
  revenueTotalSince,
} from "@/lib/entitlements/ledger";
import { capSummary, windowStart } from "@/lib/entitlements/revenue";
import { FOUNDER_CAP, countFounders } from "@/lib/entitlements/store";
import {
  FOUNDER_OFFER_DAYS,
  founderCloseDate,
  founderClosedByDate,
} from "@/lib/entitlements/founder";
import { BillingOpenForm } from "./billing-form";
import { PaymentForm } from "./payment-form";
import { PaymentList } from "./payment-list";
import { RevenueCapForm } from "./revenue-form";

export const revalidate = 0;

export const metadata = { title: "Billing" };

const RECENT_PAYMENTS = 25;

const CAP_STATUS_LABELS = {
  none: "No cap set",
  under: "Under cap",
  near: "Near cap",
  over: "Over cap",
} as const;

function offerState(closedByDate: boolean, spotsLeft: number): string {
  if (closedByDate) return "Closed: the close date has passed";
  if (spotsLeft === 0) return `Closed: all ${FOUNDER_CAP} spots are taken`;
  return "Open";
}

export default async function BillingPage() {
  await requireMerqoTeam();
  // eslint-disable-next-line react-hooks/purity -- the wall clock is read once per request on purpose
  const now = Date.now();
  const revenueConfig = await getRevenueConfig();
  const from = windowStart(revenueConfig.windowStart, now);
  const [opensAt, founders, total, payments, catalog] = await Promise.all([
    getBillingOpensAt(),
    countFounders(),
    revenueTotalSince(from),
    listRecentPayments(RECENT_PAYMENTS),
    loadPlanCatalog(),
  ]);
  const founderMonthly =
    catalog.find((p) => p.kind === "kit" && p.slug === "qkit")
      ?.founderMonthlyCents ?? null;
  const cap = capSummary(total, revenueConfig.capCents);
  const close = founderCloseDate(opensAt);
  const closedByDate = founderClosedByDate(opensAt, now);
  const spotsLeft = closedByDate ? 0 : Math.max(0, FOUNDER_CAP - founders);
  const state = offerState(closedByDate, spotsLeft);

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-5 py-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Admin
        </p>
        <h1 className="font-display text-3xl font-semibold leading-none sm:text-4xl">
          Billing
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          When billing opens, and where the founder offer stands.
        </p>
        {planOrdersEnabled() && (
          <Link
            href="/admin/plan-orders"
            className="mt-2 inline-block text-sm font-medium hover:underline"
          >
            Plan orders
          </Link>
        )}
      </div>

      <section className="rounded-xl border bg-card p-5 shadow-sm">
        <h2 className="font-display text-lg font-bold">Billing open date</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          The founder offer closes {FOUNDER_OFFER_DAYS} days after this date, or
          once {FOUNDER_CAP} founders have joined, whichever comes first. Leave
          it empty until billing is ready.
        </p>
        <BillingOpenForm current={opensAt ? sgDayKey(opensAt) : null} />
      </section>

      <section className="rounded-xl border bg-card p-5 shadow-sm">
        <h2 className="font-display text-lg font-bold">Founder offer</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">State</dt>
            <dd className="font-medium">{state}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Spots left</dt>
            <dd className="font-medium">
              {spotsLeft} of {FOUNDER_CAP}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Closes by date</dt>
            <dd className="font-medium">
              {close ? sgDayKey(close) : "No open date set"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Founder price</dt>
            <dd className="font-medium">
              {founderMonthly === null
                ? "Not set in the catalog"
                : `${formatMoney(annualCents(founderMonthly))}/yr or ${formatMoney(founderMonthly)}/mo`}
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-xl border bg-card p-5 shadow-sm">
        <h2 className="font-display text-lg font-bold">Revenue</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Received since {from}</dt>
            <dd className="font-medium">{formatMoney(total)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Status</dt>
            <dd className="font-medium">{CAP_STATUS_LABELS[cap.status]}</dd>
          </div>
          {revenueConfig.capCents !== null && (
            <>
              <div>
                <dt className="text-muted-foreground">Cap</dt>
                <dd className="font-medium">
                  {formatMoney(revenueConfig.capCents)}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Used</dt>
                <dd className="font-medium">
                  {(cap.percentUsed ?? 0).toFixed(1)}%
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Remaining</dt>
                <dd className="font-medium">
                  {formatMoney(cap.remainingCents ?? 0)}
                </dd>
              </div>
            </>
          )}
        </dl>
        <RevenueCapForm
          capDollars={
            revenueConfig.capCents === null
              ? ""
              : centsToDollarString(revenueConfig.capCents)
          }
          windowStart={revenueConfig.windowStart}
          defaultWindowStart={windowStart(null, now)}
        />
      </section>

      <section className="rounded-xl border bg-card p-5 shadow-sm">
        <h2 className="font-display text-lg font-bold">Record a payment</h2>
        <PaymentForm today={sgDayKey(now)} />
      </section>

      <section>
        <h2 className="font-display text-lg font-bold">Latest payments</h2>
        <PaymentList payments={payments} showVendor />
      </section>
    </main>
  );
}
