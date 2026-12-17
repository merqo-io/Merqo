import { formatMoney, sgDayKey } from "@merqo/ui";
import { Badge } from "@merqo/ui/primitives";
import { planLabel } from "@/lib/pricing/format";
import {
  statusLabel,
  subscriptionPeriodLine,
  syncFailureLabel,
} from "./subscription-labels";
import {
  eventPassChargeCents,
  eventPassTopUpCents,
  type EventPassTerms,
} from "@/lib/pricing/calc";
import type { EventPassUsageResult } from "@/lib/event-pass-usage-client";
import { FOUNDER_CAP } from "@/lib/entitlements/store";
import { formatFounderNumber } from "@/lib/entitlements/founder";
import type {
  EventPassRow,
  SubscriptionRow,
  SyncRow,
} from "@/lib/entitlements/store";
import {
  SubscriptionLifecycle,
  lifecycleBadge,
} from "./subscription-lifecycle";
import {
  CancelEventPassButton,
  CancelSubscriptionButton,
  RefundEndSubscriptionButton,
  GrantSubscriptionForm,
  MintEventPassForm,
  RepushButton,
  SettleEventPassButton,
  type RequestPrefill,
  type SellablePlan,
} from "./subscription-controls";

const day = sgDayKey;

function founderLabel(
  until: string | null,
  nowMs: number,
  founderNumber: number | null,
): string {
  const name =
    founderNumber === null
      ? "Founder"
      : `Founder ${formatFounderNumber(founderNumber)}`;
  if (!until) return name;
  return Date.parse(until) > nowMs
    ? `${name} until ${day(until)}`
    : `${name} (benefits ended)`;
}

const SYNC_BADGES = {
  ok: { variant: "success", label: "In sync" },
  failed: { variant: "soft-destructive", label: "Failed" },
  skipped: { variant: "muted", label: "Not configured" },
} as const;

type PassTerms = EventPassTerms & { durationDays: number };

/** Usage and settle figures under one pass row. The charge is recomputed from
 *  the live terms only while the pass is unsettled; a settled pass shows the
 *  figures recorded at settle time. */
function PassUsageLine({
  pass,
  email,
  usage,
  terms,
  nowMs,
}: {
  pass: EventPassRow;
  email: string;
  usage: EventPassUsageResult | undefined;
  terms: PassTerms | null;
  nowMs: number;
}) {
  if (
    pass.status === "settled" &&
    pass.settledCups !== null &&
    pass.settledCents !== null
  ) {
    return (
      <p className="basis-full text-xs text-muted-foreground">
        Settled {pass.settledAt ? day(pass.settledAt) : ""}: top-up{" "}
        {formatMoney(pass.settledCents)} ({formatMoney(pass.prepaidCents)}{" "}
        prepaid)
      </p>
    );
  }
  if (pass.status !== "active" || !usage || Date.parse(pass.startsAt) > nowMs) {
    return null;
  }
  if (!usage.ok) {
    const ended = Date.parse(pass.endsAt) <= nowMs;
    return (
      <div className="flex basis-full flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Usage unavailable.{ended && " Settle is disabled."}
        </p>
        {ended && (
          <SettleEventPassButton
            email={email}
            passId={pass.id}
            disabled
            topUpCents={null}
          />
        )}
      </div>
    );
  }
  if (Date.parse(pass.endsAt) > nowMs || !terms) {
    return (
      <p className="basis-full text-xs text-muted-foreground">
        {usage.cups} cups so far
      </p>
    );
  }
  const total = eventPassChargeCents(terms);
  const topUp = eventPassTopUpCents(terms, pass.prepaidCents);
  return (
    <div className="flex basis-full flex-wrap items-center justify-between gap-2">
      <p className="text-xs text-muted-foreground">
        {usage.cups} cups, total {formatMoney(total)},{" "}
        {formatMoney(pass.prepaidCents)} prepaid, top-up due{" "}
        {formatMoney(topUp)}
      </p>
      <SettleEventPassButton
        email={email}
        passId={pass.id}
        disabled={false}
        topUpCents={topUp}
      />
    </div>
  );
}

export function SubscriptionSection({
  email,
  subscriptions,
  eventPasses,
  syncRows,
  pushOnlySlugs = [],
  plans,
  eventTerms,
  passUsage,
  founderCount,
  founderPlans = [],
  founderNumber,
  today,
  request,
  nowMs,
}: {
  email: string;
  subscriptions: SubscriptionRow[];
  eventPasses: EventPassRow[];
  syncRows: SyncRow[];
  /** Kits that take entitlement pushes but have no grant (e.g. printkit). */
  pushOnlySlugs?: string[];
  plans: SellablePlan[];
  eventTerms: PassTerms | null;
  passUsage: Record<string, EventPassUsageResult>;
  founderCount: number;
  /** Plan slugs a grant to this vendor would price as Founders. */
  founderPlans?: string[];
  founderNumber: number | null;
  today: string;
  request: (RequestPrefill & { kind: string }) | null;
  nowMs: number;
}) {
  const slotsLeft = Math.max(0, FOUNDER_CAP - founderCount);
  return (
    <>
      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold">Subscriptions</h2>
        {request && (
          <p className="rounded-xl border border-dashed bg-card p-3 text-sm">
            Open request: {request.kind} to{" "}
            <span className="font-medium">{planLabel(request.planSlug)}</span>.
            Making the change below resolves it.
          </p>
        )}
        {subscriptions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No subscriptions. This vendor is on the free tier.
          </p>
        ) : (
          <ul className="space-y-2">
            {subscriptions.map((s) => {
              const badge = lifecycleBadge(s, nowMs);
              return (
                <li
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3.5 shadow-sm"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">
                        {planLabel(s.planSlug)}
                      </span>
                      <Badge
                        variant={s.status === "active" ? "success" : "muted"}
                        className="border-0 px-1.5 py-0"
                      >
                        {statusLabel(s.status)}
                      </Badge>
                      {badge && (
                        <Badge
                          variant={badge.variant}
                          className="border-0 px-1.5 py-0"
                        >
                          {badge.label}
                        </Badge>
                      )}
                      {s.founder && (
                        <Badge variant="gold" className="border-0 px-1.5 py-0">
                          {founderLabel(s.founderUntil, nowMs, founderNumber)}
                        </Badge>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatMoney(s.lockedPriceCents)} per {s.interval}.{" "}
                      {subscriptionPeriodLine(s, nowMs, {
                        start: day(s.currentPeriodStart),
                        end: day(s.currentPeriodEnd),
                      })}
                    </p>
                  </div>
                  {s.status === "active" && (
                    <div className="flex flex-wrap items-center gap-1">
                      {!s.cancelAtPeriodEnd && (
                        <CancelSubscriptionButton
                          email={email}
                          subscriptionId={s.id}
                          label={planLabel(s.planSlug)}
                          requestId={request?.id}
                        />
                      )}
                      <RefundEndSubscriptionButton
                        email={email}
                        subscriptionId={s.id}
                        label={planLabel(s.planSlug)}
                      />
                    </div>
                  )}
                  <SubscriptionLifecycle
                    email={email}
                    sub={s}
                    plans={plans}
                    today={today}
                    nowMs={nowMs}
                  />
                </li>
              );
            })}
          </ul>
        )}
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <h3 className="font-display text-base font-bold">
            Grant or change a subscription
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Founder slots left: {slotsLeft} of {FOUNDER_CAP}. Saving a plan the
            vendor already holds updates it in place.
          </p>
          <GrantSubscriptionForm
            email={email}
            plans={plans}
            today={today}
            founderSlotsLeft={slotsLeft}
            founderPlans={founderPlans}
            current={subscriptions
              .filter((s) => s.status === "active")
              .map((s) => planLabel(s.planSlug))}
            request={request}
          />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold">Event passes</h2>
        {eventPasses.length === 0 ? (
          <p className="text-sm text-muted-foreground">No event passes.</p>
        ) : (
          <ul className="space-y-2">
            {eventPasses.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3.5 shadow-sm"
              >
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  {day(p.startsAt)} to {day(p.endsAt)}
                  <Badge
                    variant={p.status === "active" ? "success" : "muted"}
                    className="border-0 px-1.5 py-0"
                  >
                    {statusLabel(p.status)}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatMoney(p.prepaidCents)} prepaid
                  </span>
                </p>
                {p.status === "active" && (
                  <CancelEventPassButton email={email} passId={p.id} />
                )}
                <PassUsageLine
                  pass={p}
                  email={email}
                  usage={passUsage[p.id]}
                  terms={eventTerms}
                  nowMs={nowMs}
                />
              </li>
            ))}
          </ul>
        )}
        {eventTerms && (
          <div className="rounded-xl border bg-card p-5 shadow-sm">
            <h3 className="font-display text-base font-bold">
              Mint an event pass
            </h3>
            <MintEventPassForm
              email={email}
              today={today}
              priceCents={eventTerms.priceCents}
              durationDays={eventTerms.durationDays}
            />
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold">Kit entitlements</h2>
          <RepushButton email={email} />
        </div>
        {syncRows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing pushed yet. Any grant, cancel or pass pushes it.
          </p>
        ) : (
          <ul className="space-y-2">
            {syncRows.map((r) => {
              const badge = SYNC_BADGES[r.lastStatus];
              const failure = syncFailureLabel(r);
              return (
                <li
                  key={r.kitSlug}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3.5 shadow-sm"
                >
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono">{r.kitSlug}</span>
                    {r.tier && (
                      <span className="text-muted-foreground">{r.tier}</span>
                    )}
                    <Badge
                      variant={badge.variant}
                      className="border-0 px-1.5 py-0"
                    >
                      {badge.label}
                    </Badge>
                    {r.lastStatus !== "ok" && failure && (
                      <span className="text-xs text-muted-foreground">
                        {failure}
                      </span>
                    )}
                  </p>
                  {pushOnlySlugs.includes(r.kitSlug) && (
                    <p className="basis-full text-xs text-muted-foreground">
                      Included with qkit Full, no grant needed
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Last try {day(r.lastAttemptAt)}, last success{" "}
                    {r.lastSuccessAt ? day(r.lastSuccessAt) : "never"}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
