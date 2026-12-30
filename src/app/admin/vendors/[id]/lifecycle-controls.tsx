"use client";
import { AdminActionDialog, formatMoney } from "@merqo/ui";
import { useAfterClose } from "../../use-after-close";
import { formatDay } from "./format-day";
import { useState } from "react";
import { toast } from "sonner";
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@merqo/ui/primitives";
import { admin } from "@/lib/admin-manifest";
import {
  changePlanAction,
  clearScheduledPlanAction,
  endPauseAction,
  pauseSubscriptionAction,
} from "./lifecycle-actions";

export interface PlanChangeOption {
  slug: string;
  label: string;
  hint: string;
  kind: "upgrade" | "downgrade";
}

export function PauseSubscriptionForm({
  email,
  subscriptionId,
  today,
}: {
  email: string;
  subscriptionId: string;
  today: string;
}) {
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState("");
  const valid = startsOn !== "" && endsOn > startsOn;

  const closing = useAfterClose(() => setEndsOn(""));

  async function pause({ reason }: { reason?: string }) {
    if (closing.hasSucceeded()) return;
    const res = await pauseSubscriptionAction({
      email,
      subscriptionId,
      startsOn,
      endsOn,
      reason,
    });
    if (res.success) {
      toast.success(`Paused until ${endsOn}`);
      closing.succeed();
    }
    return res;
  }

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      aria-label="Pause subscription"
      className="grid gap-3 sm:grid-cols-3"
    >
      <div className="space-y-1.5">
        <Label htmlFor={`pause-start-${subscriptionId}`}>Pause from</Label>
        <Input
          id={`pause-start-${subscriptionId}`}
          type="date"
          required
          value={startsOn}
          onChange={(e) => setStartsOn(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`pause-end-${subscriptionId}`}>Back on</Label>
        <Input
          id={`pause-end-${subscriptionId}`}
          type="date"
          required
          value={endsOn}
          onChange={(e) => setEndsOn(e.target.value)}
        />
      </div>
      <div className="self-end">
        <AdminActionDialog
          capability={admin.capabilities["merqo.subscription.pause"]}
          triggerLabel="Pause"
          triggerVariant="default"
          title="Pause this subscription?"
          description={closing.wrap(
            valid &&
              `${email} is paused from ${formatDay(startsOn)} and back on ${formatDay(endsOn)}. While paused this plan gives no paid features, so kits drop to Free unless another plan or pass covers them. The paid period is extended by the paused days. Your reason is saved with this action in the activity log.`,
          )}
          confirmLabel="Pause"
          pendingLabel="Pausing…"
          disabled={!valid}
          className="min-h-11"
          onAction={pause}
        />
      </div>
    </form>
  );
}

export function EndPauseButton({
  email,
  pauseId,
}: {
  email: string;
  pauseId: string;
}) {
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.subscription.end-pause"]}
      triggerVariant="ghost"
      className="min-h-11"
      title={`End this pause for ${email}?`}
      description="The plan resumes today and the paid period gives back the days not paused."
      pendingLabel="Ending…"
      onAction={async () => {
        const res = await endPauseAction({ email, pauseId });
        if (res.success) toast.success(`Ended the pause for ${email}`);
        return res;
      }}
    />
  );
}

export function ChangePlanForm({
  email,
  subscriptionId,
  options,
}: {
  email: string;
  subscriptionId: string;
  options: PlanChangeOption[];
}) {
  const [slug, setSlug] = useState(options[0]?.slug ?? "");
  // The page refreshes with the new plan off the list while the dialog is still
  // up, so the plan being confirmed is held until it has closed.
  const [confirming, setConfirming] = useState<PlanChangeOption>();
  const chosen =
    confirming ?? options.find((o) => o.slug === slug) ?? options[0];
  const closing = useAfterClose(() => setConfirming(undefined));

  if (options.length === 0) return null;

  async function change() {
    if (closing.hasSucceeded()) return;
    setConfirming(chosen);
    // A refusal and a rejected request both have to release the held plan, or
    // the select stays stuck on it.
    const res = await changePlanAction({
      email,
      subscriptionId,
      planSlug: chosen.slug,
    }).catch((err: unknown) => {
      setConfirming(undefined);
      throw err;
    });
    if (res.success) closing.succeed();
    else setConfirming(undefined);
    if (res.success && res.kind === "upgrade") {
      toast.success(
        `Now on ${chosen.label}. Collect ${formatMoney(res.owedCents)} by PayNow.`,
      );
    } else if (res.success) {
      toast.success(
        `Changes to ${chosen.label} on ${formatDay(res.effectiveOn)}`,
      );
    }
    return res;
  }

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      aria-label="Change plan"
      className="flex flex-wrap items-end gap-3"
    >
      <div className="w-full space-y-1.5 sm:w-56">
        <Label htmlFor={`change-plan-${subscriptionId}`}>Change plan</Label>
        <Select value={chosen.slug} onValueChange={setSlug}>
          <SelectTrigger
            id={`change-plan-${subscriptionId}`}
            aria-label="New plan"
            className="w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.slug} value={o.slug}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <AdminActionDialog
        capability={
          admin.capabilities[
            chosen.kind === "downgrade"
              ? "merqo.subscription.schedule-change"
              : "merqo.subscription.upgrade"
          ]
        }
        triggerLabel="Change plan"
        triggerVariant="default"
        title={`Change ${email} to ${chosen.label}?`}
        description={closing.wrap(chosen.hint)}
        confirmLabel="Change plan"
        pendingLabel="Saving…"
        className="min-h-11"
        onAction={change}
      />
      <p className="basis-full text-xs text-muted-foreground">{chosen.hint}</p>
    </form>
  );
}

export function ClearScheduledButton({
  email,
  subscriptionId,
}: {
  email: string;
  subscriptionId: string;
}) {
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.subscription.clear-schedule"]}
      triggerLabel="Keep current plan"
      triggerVariant="ghost"
      className="min-h-11"
      title={`Drop the scheduled plan change for ${email}?`}
      description="The subscription renews on its current plan."
      confirmLabel="Drop change"
      pendingLabel="Saving…"
      onAction={async () => {
        const res = await clearScheduledPlanAction({ email, subscriptionId });
        if (res.success) toast.success("Scheduled change removed");
        return res;
      }}
    />
  );
}
