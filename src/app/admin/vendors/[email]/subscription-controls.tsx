"use client";
import { formatMoney, InfoTooltip } from "@merqo/ui";
import { useState } from "react";
import { toast } from "sonner";
import { useAsyncAction } from "@/hooks/use-async-action";
import { planLabel } from "@/lib/pricing/format";
import {
  Button,
  Input,
  Label,
  Switch,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@merqo/ui/primitives";
import { ConfirmAdminAction } from "../../confirm-admin-action";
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
  const { pending, run } = useAsyncAction();
  const prefilled = plans.some((p) => p.slug === request?.planSlug);
  const [slug, setSlug] = useState(
    prefilled && request ? request.planSlug : (plans[0]?.slug ?? ""),
  );
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [founderInput, setFounderInput] = useState<boolean | null>(null);
  const [replaceCurrent, setReplaceCurrent] = useState(true);
  const [periodStart, setPeriodStart] = useState(today);
  const [anchorInput, setAnchorInput] = useState<string | null>(null);

  const founderApplies = founderPlans.includes(slug);
  const founder = founderApplies && (founderInput ?? true);
  const anchor = anchorInput ?? periodStart;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    run(async () => {
      const res = await grantSubscriptionAction({
        email,
        planSlug: slug,
        interval,
        periodStart,
        renewalAnchor: anchor,
        founder,
        replaceCurrent,
        requestId: request?.id,
      });
      if (res.success) {
        toast.success(`Saved ${planLabel(slug)} for ${email}`);
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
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
        <Button type="submit" size="sm" disabled={pending || !slug}>
          {pending ? "Saving…" : "Save subscription"}
        </Button>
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
  return (
    <ConfirmAdminAction
      trigger={
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-label={`Cancel ${label} for ${email} at period end`}
        >
          Cancel at period end
        </Button>
      }
      title={
        <>
          Cancel {label} for {email}?
        </>
      }
      description={
        <>
          They keep the plan until the end of the period they paid for, then
          drop to Free. To end it now after a refund, use Refund and end now.
        </>
      }
      action={() =>
        cancelSubscriptionAction({ email, subscriptionId, requestId })
      }
      successMessage={`${label} for ${email} ends at the end of the period`}
      confirmLabel="Cancel at period end"
      pendingLabel="Cancelling…"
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
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <ConfirmAdminAction
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setReason("");
      }}
      trigger={
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-label={`Refund and end ${label} now for ${email}`}
          className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          Refund and end now
        </Button>
      }
      title={
        <>
          Refund and end {label} for {email} now?
        </>
      }
      description={
        <>
          Merqo does not move money: send the refund yourself, this only records
          it.
        </>
      }
      consequence={<>Their kits drop to Free right away.</>}
      body={
        <div className="space-y-1.5">
          <Label htmlFor="refund-reason">Reason (optional)</Label>
          <Textarea
            id="refund-reason"
            rows={3}
            value={reason}
            maxLength={200}
            placeholder="e.g. Refunded S$19.90 by PayNow, ref 1234"
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      }
      action={() =>
        refundEndSubscriptionAction({ email, subscriptionId, reason })
      }
      successMessage={`Ended ${label} for ${email} and recorded the refund`}
      confirmLabel="Refund and end now"
      pendingLabel="Ending…"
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
  const { pending, run } = useAsyncAction();
  const [startsAt, setStartsAt] = useState(today);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    run(async () => {
      const res = await mintEventPassAction({ email, startsAt });
      if (res.success) {
        toast.success(`Minted an event pass for ${email}`);
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 flex flex-wrap items-end gap-3">
      <div className="space-y-1.5">
        <Label htmlFor="pass-start">Pass starts</Label>
        <Input
          id="pass-start"
          type="date"
          required
          value={startsAt}
          onChange={(e) => setStartsAt(e.target.value)}
        />
      </div>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Minting…" : "Mint event pass"}
      </Button>
      <p className="basis-full text-xs text-muted-foreground">
        Runs {durationDays} days. Mint it after the vendor has prepaid{" "}
        {formatMoney(priceCents)} by PayNow.
      </p>
    </form>
  );
}

export function CancelEventPassButton({
  email,
  passId,
}: {
  email: string;
  passId: string;
}) {
  return (
    <ConfirmAdminAction
      trigger={
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-label={`Cancel the event pass for ${email}`}
        >
          Cancel pass
        </Button>
      }
      title={<>Cancel this event pass for {email}?</>}
      description={<>The kits stop applying the pass window right away.</>}
      action={() => cancelEventPassAction({ email, passId })}
      successMessage={`Cancelled the event pass for ${email}`}
      confirmLabel="Cancel pass"
      pendingLabel="Cancelling…"
    />
  );
}

export function SettleEventPassButton({
  email,
  passId,
  disabled,
  topUpCents,
}: {
  email: string;
  passId: string;
  disabled: boolean;
  topUpCents: number | null;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <ConfirmAdminAction
        trigger={
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={disabled}
            aria-label={`Mark the event pass for ${email} settled`}
          >
            Mark settled
          </Button>
        }
        title={<>Mark this event pass settled?</>}
        description={
          <>
            Record the usage now and close the pass.
            {topUpCents !== null && (
              <> Top-up due {formatMoney(topUpCents)}.</>
            )}{" "}
            Cups are re-read when you confirm, so the final figure may differ.
            Merqo does not charge; collect it yourself.
          </>
        }
        action={() => settleEventPassAction({ email, passId })}
        successMessage={`Settled the event pass for ${email}`}
        confirmLabel="Mark settled"
        destructive={false}
        pendingLabel="Settling…"
      />
      {disabled && (
        <InfoTooltip
          trigger="tap"
          ariaLabel="Why settle is disabled"
          content="Usage could not be loaded, so the top-up cannot be worked out."
        />
      )}
    </span>
  );
}

export function RepushButton({ email }: { email: string }) {
  const { pending, run } = useAsyncAction();

  function onClick() {
    if (pending) return;
    run(async () => {
      const res = await repushEntitlementsAction({ email });
      if (!res.success) {
        toast.error(res.error);
      } else if (res.failed === 0) {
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
    });
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      disabled={pending}
    >
      {pending ? "Pushing…" : "Re-push to kits"}
    </Button>
  );
}
