import { ElevatedCard, EmptyState, Section, formatMoney } from "@merqo/ui";
import { subscriptionPhase } from "@/lib/entitlements/lifecycle";
import { KITS } from "@/lib/kits";
import { formatDay, passDates } from "./format-day";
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
import { PastRows } from "./past-rows";
import { SYNC_BADGES, StateBadge, statusTone } from "./status-badges";

const day = formatDay;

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

const kitName = (slug: string) =>
  KITS.find((k) => k.slug === slug)?.name ?? slug;

const tierName = (tier: string) => (tier === "paid" ? "Paid" : planLabel(tier));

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
            startsAt={pass.startsAt}
            endsAt={pass.endsAt}
            prepaidCents={pass.prepaidCents}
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
        startsAt={pass.startsAt}
        endsAt={pass.endsAt}
        prepaidCents={pass.prepaidCents}
        disabled={false}
        topUpCents={topUp}
      />
    </div>
  );
}

/** The vendor page's billing panels. A plain function, not a component, so the
 *  page template can give each one its own section and heading. */
export function subscriptionPanels({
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
  const isPastSub = (s: SubscriptionRow) =>
    s.status !== "active" || subscriptionPhase(s, nowMs).kind === "expired";
  const byNewest =
    <T,>(start: (x: T) => string) =>
    (a: T, b: T) =>
      Date.parse(start(b)) - Date.parse(start(a));
  const currentSubs = subscriptions.filter((s) => !isPastSub(s));
  const pastSubs = subscriptions
    .filter(isPastSub)
    .sort(byNewest((s) => s.currentPeriodStart));
  const currentPasses = eventPasses.filter((p) => p.status === "active");
  const pastPasses = eventPasses
    .filter((p) => p.status !== "active")
    .sort(byNewest((p) => p.startsAt));

  const subscriptionRow = (s: SubscriptionRow) => {
    const badge = lifecycleBadge(s, nowMs);
    return (
      <ElevatedCard
        as="li"
        key={s.id}
        className="flex flex-wrap items-center justify-between gap-2 p-3.5"
      >
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{planLabel(s.planSlug)}</span>
            <StateBadge
              tone={statusTone(s.status)}
              label={statusLabel(s.status)}
            />
            {badge && <StateBadge tone={badge.tone} label={badge.label} />}
            {s.founder && (
              <StateBadge
                tone="gold"
                label={founderLabel(s.founderUntil, nowMs, founderNumber)}
              />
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
        {!isPastSub(s) && (
          <div className="flex flex-wrap items-center gap-2">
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
      </ElevatedCard>
    );
  };

  const passRow = (p: EventPassRow) => (
    <ElevatedCard
      as="li"
      key={p.id}
      className="flex flex-wrap items-center justify-between gap-2 p-3.5"
    >
      <p className="flex flex-wrap items-center gap-2 text-sm">
        {passDates(p.startsAt, p.endsAt)}
        <StateBadge tone={statusTone(p.status)} label={statusLabel(p.status)} />
        <span className="text-xs text-muted-foreground">
          {formatMoney(p.prepaidCents)} prepaid
        </span>
      </p>
      {p.status === "active" && (
        <CancelEventPassButton
          email={email}
          passId={p.id}
          startsAt={p.startsAt}
          endsAt={p.endsAt}
          prepaidCents={p.prepaidCents}
        />
      )}
      <PassUsageLine
        pass={p}
        email={email}
        usage={passUsage[p.id]}
        terms={eventTerms}
        nowMs={nowMs}
      />
    </ElevatedCard>
  );

  const subscriptionsPanel = (
    <div className="space-y-3">
      {request && (
        <p className="rounded-xl border border-dashed bg-card p-3 text-sm">
          Open request: {request.kind} to{" "}
          <span className="font-medium">{planLabel(request.planSlug)}</span>.
          Making the change below resolves it.
        </p>
      )}
      {subscriptions.length === 0 ? (
        <EmptyState
          size="compact"
          title="No subscriptions. This vendor is on the free tier."
        />
      ) : (
        <div className="space-y-2">
          {currentSubs.length > 0 && (
            <ul className="space-y-2">{currentSubs.map(subscriptionRow)}</ul>
          )}
          <PastRows noun="subscriptions" rows={pastSubs.map(subscriptionRow)} />
        </div>
      )}
      <Section
        title="Grant or change a subscription"
        description={`Founder slots left: ${slotsLeft} of ${FOUNDER_CAP}. Saving a plan the vendor already holds updates it in place.`}
        surface="elevated"
      >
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
      </Section>
    </div>
  );

  const passesPanel = (
    <div className="space-y-3">
      {eventPasses.length === 0 ? (
        <EmptyState size="compact" title="No event passes." />
      ) : (
        <div className="space-y-2">
          {currentPasses.length > 0 && (
            <ul className="space-y-2">{currentPasses.map(passRow)}</ul>
          )}
          <PastRows noun="passes" rows={pastPasses.map(passRow)} />
        </div>
      )}
      {eventTerms && (
        <Section title="Mint an event pass" surface="elevated">
          <MintEventPassForm
            email={email}
            today={today}
            priceCents={eventTerms.priceCents}
            durationDays={eventTerms.durationDays}
          />
        </Section>
      )}
    </div>
  );

  const entitlementsPanel = (
    <div className="space-y-3">
      <div>
        <RepushButton email={email} />
      </div>
      {syncRows.length === 0 ? (
        <EmptyState
          size="compact"
          title="Nothing pushed yet. Any grant, cancel or pass pushes it."
        />
      ) : (
        <ul className="space-y-2">
          {syncRows.map((r) => {
            const badge = SYNC_BADGES[r.lastStatus];
            const failure = syncFailureLabel(r);
            return (
              <ElevatedCard
                as="li"
                key={r.kitSlug}
                className="flex flex-wrap items-center justify-between gap-2 p-3.5"
              >
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{kitName(r.kitSlug)}</span>
                  {r.tier && (
                    <span className="text-muted-foreground">
                      {tierName(r.tier)}
                    </span>
                  )}
                  <StateBadge tone={badge.tone} label={badge.label} />
                  {r.lastStatus !== "ok" && failure && (
                    <span className="text-xs text-muted-foreground">
                      {failure}
                    </span>
                  )}
                </p>
                {pushOnlySlugs.includes(r.kitSlug) &&
                  r.kitSlug === "printkit" && (
                    <p className="basis-full text-xs text-muted-foreground">
                      Included with {kitName("qkit")} Full, no grant needed
                    </p>
                  )}
                <p className="text-xs text-muted-foreground">
                  Last try {day(r.lastAttemptAt)}, last success{" "}
                  {r.lastSuccessAt ? day(r.lastSuccessAt) : "never"}
                </p>
              </ElevatedCard>
            );
          })}
        </ul>
      )}
    </div>
  );

  return [
    { title: "Subscriptions", content: subscriptionsPanel },
    { title: "Event passes", content: passesPanel },
    { title: "Kit entitlements", content: entitlementsPanel },
  ];
}
