import { formatMoney } from "@merqo/ui";
import {
  quotePlanChange,
  subscriptionPhase,
} from "@/lib/entitlements/lifecycle";
import type { SubscriptionRow } from "@/lib/entitlements/store";
import { planLabel } from "@/lib/pricing/format";
import {
  ChangePlanForm,
  ClearScheduledButton,
  EndPauseButton,
  PauseSubscriptionForm,
  type PlanChangeOption,
} from "./lifecycle-controls";
import { formatDay } from "./format-day";
import { RevealButton } from "./reveal-button";
import type { SellablePlan } from "./subscription-controls";
import { StateBadge, type BadgeTone } from "./status-badges";

export function lifecycleBadge(
  sub: SubscriptionRow,
  nowMs: number,
): { label: string; tone: BadgeTone } | null {
  const phase = subscriptionPhase(sub, nowMs);
  if (
    sub.status === "active" &&
    sub.cancelAtPeriodEnd &&
    phase.kind !== "expired"
  ) {
    return {
      label: `${planLabel(sub.planSlug)} until ${formatDay(sub.currentPeriodEnd)}, then Free`,
      tone: "muted",
    };
  }
  if (phase.kind === "grace") {
    const days = phase.daysLeft;
    return {
      label: `Grace: ${days} ${days === 1 ? "day" : "days"} left`,
      tone: "danger",
    };
  }
  if (phase.kind === "paused") {
    return { label: `Paused until ${formatDay(phase.endsOn)}`, tone: "muted" };
  }
  if (phase.kind === "expired" && sub.status === "active") {
    return { label: "Lapsed", tone: "danger" };
  }
  return null;
}

function changeOptions(
  sub: SubscriptionRow,
  plans: SellablePlan[],
  nowMs: number,
): PlanChangeOption[] {
  return plans
    .filter((p) => p.slug !== sub.planSlug)
    .map((p) => {
      const quote = quotePlanChange({
        interval: sub.interval,
        lockedPriceCents: sub.lockedPriceCents,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
        newMonthlyCents: p.monthlyCents,
        nowMs,
        pauses: sub.pauses,
      });
      const hint =
        quote.kind === "upgrade"
          ? `Upgrades now. Collect ${formatMoney(quote.owedCents)} by PayNow for the rest of this period. The billing date stays ${formatDay(sub.currentPeriodEnd)}.`
          : `Takes effect when you renew on ${formatDay(sub.currentPeriodEnd)}.`;
      return {
        slug: p.slug,
        label: planLabel(p.slug),
        hint,
        kind: quote.kind,
      };
    });
}

/** Pause, plan change and scheduled-change controls for one active
 *  subscription. Only manually collected rows have them: nothing else here
 *  could collect the difference. */
export function SubscriptionLifecycle({
  email,
  sub,
  plans,
  today,
  nowMs,
}: {
  email: string;
  sub: SubscriptionRow;
  plans: SellablePlan[];
  today: string;
  nowMs: number;
}) {
  if (sub.status !== "active" || sub.source !== "admin_manual") return null;
  const pauses = (sub.pauses ?? []).filter((p) => p.endsOn > today);
  return (
    <div className="basis-full space-y-3 border-t pt-3">
      {sub.scheduledPlanSlug && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <StateBadge
            tone="muted"
            label={`Changes to ${planLabel(sub.scheduledPlanSlug)} on ${formatDay(sub.currentPeriodEnd)}`}
          />
          <ClearScheduledButton email={email} subscriptionId={sub.id} />
        </p>
      )}
      {pauses.map((p) => (
        <p
          key={p.id}
          className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
        >
          Pause {formatDay(p.startsOn)} to {formatDay(p.endsOn)}
          {p.reason && ` (${p.reason})`}
          <EndPauseButton email={email} pauseId={p.id} />
        </p>
      ))}
      <RevealButton label="Schedule a pause">
        <PauseSubscriptionForm
          email={email}
          subscriptionId={sub.id}
          today={today}
        />
      </RevealButton>
      {sub.founder ? (
        <p className="text-xs text-muted-foreground">
          Founder subscription: change its plan from the grant form below.
        </p>
      ) : (
        <ChangePlanForm
          email={email}
          subscriptionId={sub.id}
          options={changeOptions(sub, plans, nowMs)}
        />
      )}
    </div>
  );
}
