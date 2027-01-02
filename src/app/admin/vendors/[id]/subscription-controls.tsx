"use client";
import { AdminActionDialog, formatMoney, InfoTooltip } from "@merqo/ui";
import { useState } from "react";
import { toast } from "sonner";
import { planLabel } from "@/lib/pricing/format";
import {
  Input,
  Label,
  Switch,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@merqo/ui/primitives";
import { admin } from "@/lib/admin-manifest";
import { useAfterClose } from "../../use-after-close";
import { formatDay, passDates } from "./format-day";
import { grantSummary } from "./grant-summary";
import {
  cancelEventPassAction,
  cancelSubscriptionAction,
  grantSubscriptionAction,
  mintEventPassAction,
  refundEndSubscriptionAction,
  repushEntitlementsAction,
  settleEventPassAction,
} from "./subscription-actions";

export interface SellablePlan {
  slug: string;
  monthlyCents: number;
}

export interface RequestPrefill {
  id: string;
  planSlug: string;
}

export function GrantSubscriptionForm({
  email,
  plans,
  today,
  founderSlotsLeft,
  founderPlans,
  current,
  request,
}: {
  email: string;
  plans: SellablePlan[];
  today: string;
  founderSlotsLeft: number;
  founderPlans: string[];
  current: string[];
  request: RequestPrefill | null;
}) {
  const prefilled = plans.some((p) => p.slug === request?.planSlug);
  const [slug, setSlug] = useState(
    prefilled && request ? request.planSlug : (plans[0]?.slug ?? ""),
  );
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [founderInput, setFounderInput] = useState<boolean | null>(null);
  const [replaceCurrent, setReplaceCurrent] = useState(true);
  const [periodStart, setPeriodStart] = useState(today);
  const [anchorInput, setAnchorInput] = useState<string | null>(null);
  // The page refreshes with the new plan while the dialog is still up, so the
  // wording being confirmed is held until it has closed.
  const [confirming, setConfirming] = useState<string>();
  const closing = useAfterClose(() => setConfirming(undefined));

  const founderApplies = founderPlans.includes(slug);
  const founder = founderApplies && (founderInput ?? true);
  const anchor = anchorInput ?? periodStart;
  const chosen = plans.find((p) => p.slug === slug);
  const valid = chosen !== undefined && periodStart !== "" && anchor !== "";
  const summary = valid
    ? grantSummary({
        email,
        plan: planLabel(slug),
        monthlyCents: chosen.monthlyCents,
        interval,
        periodStart,
        founder,
        replaceCurrent,
        current,
      })
    : undefined;

  async function grant() {
    if (closing.hasSucceeded()) return;
    setConfirming(summary);
    const res = await grantSubscriptionAction({
      email,
      planSlug: slug,
      interval,
      periodStart,
      renewalAnchor: anchor,
      founder,
      replaceCurrent,
      requestId: request?.id,
    }).catch((err: unknown) => {
      setConfirming(undefined);
      throw err;
    });
    if (!res.success) {
      setConfirming(undefined);
      return res;
    }
    closing.succeed();
    if (res.warning) toast.warning(res.warning);
    else toast.success(`Saved ${planLabel(slug)} for ${email}`);
    return res;
  }

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      className="mt-4 grid gap-4 sm:grid-cols-2"
    >
      <div className="space-y-1.5">
        <Label htmlFor="sub-plan">Plan</Label>
        <Select value={slug} onValueChange={setSlug}>
          <SelectTrigger id="sub-plan" aria-label="Plan" className="w-full">
            <SelectValue placeholder="Select a plan" />
          </SelectTrigger>
          <SelectContent>
            {plans.map((p) => (
              <SelectItem key={p.slug} value={p.slug}>
                {planLabel(p.slug)} ({formatMoney(p.monthlyCents)} a month)
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sub-interval">Billing interval</Label>
        <Select
          value={interval}
          onValueChange={(v) => setInterval(v as "month" | "year")}
        >
          <SelectTrigger
            id="sub-interval"
            aria-label="Billing interval"
            className="w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="month">Monthly</SelectItem>
            <SelectItem value="year">Yearly (2 months free)</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sub-start">Period start</Label>
        <Input
          id="sub-start"
          type="date"
          required
          value={periodStart}
          onChange={(e) => setPeriodStart(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sub-anchor">Billing anchor date</Label>
        <Input
          id="sub-anchor"
          type="date"
          required
          value={anchor}
          onChange={(e) => setAnchorInput(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Usually the period start. The renewal date follows from the period
          start and billing interval.
        </p>
      </div>
      <div className="space-y-3 sm:col-span-2">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <Switch
              id="sub-founder"
              checked={founder}
              onCheckedChange={setFounderInput}
              disabled={!founderApplies}
            />
            <Label htmlFor="sub-founder" className="text-sm">
              Grant as founder
            </Label>
            {!founderApplies && (
              <InfoTooltip
                trigger="tap"
                ariaLabel="Why founder is off"
                content={
                  founderSlotsLeft === 0
                    ? "Founder spots are full"
                    : "No founder price for this plan"
                }
              />
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Founder pricing applies only when this is on and the plan supports
            it. {founderSlotsLeft} spots left.
          </p>
        </div>
        {current.length > 0 && (
          <div className="flex items-center gap-3">
            <Switch
              id="sub-replace"
              checked={replaceCurrent}
              onCheckedChange={setReplaceCurrent}
            />
            <Label htmlFor="sub-replace" className="text-sm">
              Replace current plan ({current.join(", ")})
            </Label>
          </div>
        )}
      </div>
      <div className="sm:col-span-2">
        <AdminActionDialog
          capability={admin.capabilities["merqo.subscription.grant"]}
          triggerLabel="Save subscription"
          triggerVariant="default"
          title={`Grant ${planLabel(slug)} to ${email}?`}
          description={closing.wrap(confirming ?? summary)}
          confirmLabel="Grant subscription"
          pendingLabel="Saving…"
          disabled={!valid}
          className="min-h-11"
          onAction={grant}
        />
      </div>
    </form>
  );
}

export function CancelSubscriptionButton({
  email,
  subscriptionId,
  label,
  requestId,
}: {
  email: string;
  subscriptionId: string;
  label: string;
  requestId?: string;
}) {
  const closing = useAfterClose(() => {});
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.subscription.cancel"]}
      triggerLabel={`Cancel ${label} at period end`}
      className="min-h-11"
      title={`Cancel ${label} for ${email}?`}
      description={closing.wrap(
        `They keep the plan until the end of the period they paid for, then drop to Free. To end it now after a refund, use Refund and end ${label} now. Your reason is saved with this action in the activity log.`,
      )}
      confirmLabel="Cancel at period end"
      pendingLabel="Cancelling…"
      onAction={async ({ reason }) => {
        if (closing.hasSucceeded()) return;
        const res = await cancelSubscriptionAction({
          email,
          subscriptionId,
          requestId,
          reason,
        });
        if (res.success) {
          closing.succeed();
          toast.success(`${label} for ${email} ends at the end of the period`);
        }
        return res;
      }}
    />
  );
}

export function RefundEndSubscriptionButton({
  email,
  subscriptionId,
  label,
}: {
  email: string;
  subscriptionId: string;
  label: string;
}) {
  const closing = useAfterClose(() => {});
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.subscription.refund-end"]}
      triggerLabel={`Refund and end ${label} now`}
      className="min-h-11 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
      title={`Refund and end ${label} for ${email} now?`}
      description={closing.wrap(
        "Merqo does not move money: send the refund yourself, this only records it. If a plan order paid for it, also delete that payment in Billing so the income total stays right. Your reason is saved with this action in the activity log.",
      )}
      consequence="Their kits drop to Free right away unless another plan or pass covers them."
      confirmLabel="Refund and end now"
      pendingLabel="Ending…"
      onAction={async ({ reason }) => {
        if (closing.hasSucceeded()) return;
        const res = await refundEndSubscriptionAction({
          email,
          subscriptionId,
          reason,
        });
        if (res.success) {
          closing.succeed();
          toast.success(`Ended ${label} for ${email} and recorded the refund`);
        }
        return res;
      }}
    />
  );
}

export function MintEventPassForm({
  email,
  today,
  priceCents,
  durationDays,
}: {
  email: string;
  today: string;
  priceCents: number;
  durationDays: number;
}) {
  const [startsAt, setStartsAt] = useState(today);
  const closing = useAfterClose(() => {});
  const startDay = startsAt ? formatDay(startsAt) : "";

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      className="mt-4 flex flex-wrap items-end gap-3"
    >
      <div className="space-y-1.5">
        <Label htmlFor="pass-start">Pass starts</Label>
        <Input
          id="pass-start"
          type="date"
          required
          value={startsAt}
          onChange={(e) => setStartsAt(e.target.value)}
          className="min-h-11"
        />
      </div>
      <AdminActionDialog
        capability={admin.capabilities["merqo.event-pass.mint"]}
        triggerLabel="Mint event pass"
        triggerVariant="default"
        className="min-h-11"
        disabled={startsAt === ""}
        title={`Mint an event pass for ${email}?`}
        description={closing.wrap(
          `The pass starts on ${startDay} and runs ${durationDays} days, and ${formatMoney(priceCents)} is recorded as prepaid. Minting collects no money, so mint only once the vendor has paid. This is recorded in the activity log.`,
        )}
        confirmLabel="Mint pass"
        pendingLabel="Minting…"
        onAction={async () => {
          if (closing.hasSucceeded()) return;
          const res = await mintEventPassAction({ email, startsAt });
          if (res.success) {
            closing.succeed();
            toast.success(`Minted an event pass for ${email}`);
          }
          return res;
        }}
      />
      <p className="basis-full text-xs text-muted-foreground">
        Runs {durationDays} days. Mint it after the vendor has prepaid{" "}
        {formatMoney(priceCents)} by PayNow.
      </p>
    </form>
  );
}

interface PassTarget {
  email: string;
  passId: string;
  startsAt: string;
  endsAt: string;
  prepaidCents: number;
}

export function CancelEventPassButton({
  email,
  passId,
  startsAt,
  endsAt,
  prepaidCents,
}: PassTarget) {
  const closing = useAfterClose(() => {});
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.event-pass.cancel"]}
      triggerLabel="Cancel pass"
      className="min-h-11"
      title={`Cancel the ${passDates(startsAt, endsAt)} event pass for ${email}?`}
      description={closing.wrap(
        `The pass is closed and can no longer be settled, and Merqo sends the kits the vendor's access without it. Their plan is not changed. Merqo moves no money: the ${formatMoney(prepaidCents)} prepaid is not refunded by this, so send any refund yourself. Your reason is saved with this action in the activity log.`,
      )}
      confirmLabel="Cancel this pass"
      cancelLabel="Keep pass"
      pendingLabel="Cancelling…"
      onAction={async ({ reason }) => {
        if (closing.hasSucceeded()) return;
        const res = await cancelEventPassAction({ email, passId, reason });
        if (res.success) {
          closing.succeed();
          toast.success(`Cancelled the event pass for ${email}`);
        } else {
          toast.error(res.error);
        }
        return res;
      }}
    />
  );
}

export function SettleEventPassButton({
  email,
  passId,
  startsAt,
  endsAt,
  prepaidCents,
  disabled,
  topUpCents,
}: PassTarget & { disabled: boolean; topUpCents: number | null }) {
  const closing = useAfterClose(() => {});
  const prepaid = formatMoney(prepaidCents);
  // Null only while the button is disabled, so no dialog can show it.
  const due = topUpCents
    ? `Records a top-up of ${formatMoney(topUpCents)} as paid offline (${prepaid} was prepaid). Merqo does not move money: collect it yourself first.`
    : `No top-up is due: ${prepaid} was prepaid. Merqo does not move money.`;
  return (
    <span className="inline-flex items-center gap-1.5">
      <AdminActionDialog
        capability={admin.capabilities["merqo.event-pass.settle"]}
        triggerLabel="Mark settled"
        className="min-h-11"
        disabled={disabled}
        title={`Settle the ${passDates(startsAt, endsAt)} event pass for ${email}?`}
        description={closing.wrap(
          `${due} The pass is closed and can no longer be cancelled. The amount is worked out again from the current pass price when you confirm. Your reason is saved with this action in the activity log.`,
        )}
        confirmLabel="Record and close"
        pendingLabel="Settling…"
        onAction={async ({ reason }) => {
          if (closing.hasSucceeded()) return;
          const res = await settleEventPassAction({ email, passId, reason });
          if (res.success) {
            closing.succeed();
            toast.success(`Settled the event pass for ${email}`);
          } else {
            toast.error(res.error);
          }
          return res;
        }}
      />
      {disabled && (
        <InfoTooltip
          trigger="tap"
          ariaLabel="Why settle is disabled"
          content="Usage could not be loaded, so settling is paused. Reload the page to try again."
        />
      )}
    </span>
  );
}

export function RepushButton({ email }: { email: string }) {
  const closing = useAfterClose(() => {});

  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.entitlements.repush"]}
      triggerLabel="Re-push to kits"
      className="min-h-11"
      title={`Re-push to kits for ${email}?`}
      description={closing.wrap(
        "Sends their current plan and passes to every live kit again. This is recorded in the activity log.",
      )}
      confirmLabel="Re-push"
      pendingLabel="Pushing…"
      onAction={async () => {
        if (closing.hasSucceeded()) return;
        const res = await repushEntitlementsAction({ email });
        if (!res.success) return res;
        closing.succeed();
        if (res.failed === 0) {
          toast.success(
            `Updated ${res.pushed} ${res.pushed === 1 ? "kit" : "kits"}`,
          );
        } else {
          toast.error(
            res.failed === 1
              ? "1 kit could not be updated. Try again."
              : `${res.failed} kits could not be updated. Try again.`,
          );
        }
        return res;
      }}
    />
  );
}
