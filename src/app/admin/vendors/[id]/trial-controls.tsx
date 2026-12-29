"use client";
import { useState } from "react";
import { toast } from "sonner";
import { AdminActionDialog } from "@merqo/ui";
import { useAsyncAction } from "@/hooks/use-async-action";
import { Button, Input, Label } from "@merqo/ui/primitives";
import { admin } from "@/lib/admin-manifest";
import { normalizePaynowUen } from "@/lib/entitlements/trial";
import { useAfterClose } from "../../use-after-close";
import {
  checkFirstOrderAction,
  overrideTrialAction,
  setTrialUenAction,
} from "./trial-actions";

export function TrialControls({
  email,
  paynowUen,
  canOverride,
}: {
  email: string;
  paynowUen: string | null;
  canOverride: boolean;
}) {
  const { pending, run } = useAsyncAction();
  const [uen, setUen] = useState(paynowUen ?? "");

  const uenValue = uen.trim() === "" ? undefined : uen;
  const uenShown = normalizePaynowUen(uen);

  function check() {
    if (pending) return;
    run(async () => {
      const res = await checkFirstOrderAction({ email, paynowUen: uenValue });
      if (res.success) toast.success(res.message);
      else toast.error(res.error);
    });
  }

  return (
    <div className="mt-4 space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="trial-uen">PayNow / UEN</Label>
        <div className="flex flex-wrap items-start gap-2">
          <Input
            id="trial-uen"
            value={uen}
            onChange={(e) => setUen(e.target.value)}
            maxLength={12}
            className="min-h-11 w-48"
          />
          <SaveUenButton
            email={email}
            uen={uen}
            shown={uenShown}
            disabled={pending || uenValue === undefined}
          />
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={check}
            disabled={pending}
          >
            Check first order
          </Button>
        </div>
      </div>

      {canOverride && (
        <OverrideButton
          email={email}
          uenValue={uenValue}
          shown={uenShown}
          disabled={pending}
        />
      )}
    </div>
  );
}

function SaveUenButton({
  email,
  uen,
  shown,
  disabled,
}: {
  email: string;
  uen: string;
  shown: string | null;
  disabled: boolean;
}) {
  const closing = useAfterClose(() => {});
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.trial.set-uen"]}
      triggerLabel="Save and re-check"
      className="min-h-11"
      disabled={disabled}
      title={`Save PayNow/UEN for ${email}?`}
      description={closing.wrap(
        `This saves ${shown} on their free trial. If the trial is marked Active and another account's trial already used their email, this PayNow/UEN or the PayNow mobile on their trial, it is blocked and stops giving Pro access. Paid plans are not affected. A blocked, ended or overridden trial keeps its status. With no trial yet, nothing is saved. This is recorded in the activity log.`,
      )}
      confirmLabel="Save PayNow/UEN"
      pendingLabel="Saving…"
      onAction={async () => {
        if (closing.hasSucceeded()) return;
        const res = await setTrialUenAction({ email, paynowUen: uen });
        if (res.success) {
          closing.succeed();
          toast.success(res.message);
        } else {
          toast.error(res.error);
        }
        return res;
      }}
    />
  );
}

function OverrideButton({
  email,
  uenValue,
  shown,
  disabled,
}: {
  email: string;
  uenValue: string | undefined;
  shown: string | null;
  disabled: boolean;
}) {
  const closing = useAfterClose(() => {});
  const saved = shown ? `PayNow/UEN ${shown} is saved on the new trial. ` : "";
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.trial.override"]}
      triggerLabel="Override and start trial"
      triggerVariant="default"
      className="min-h-11"
      disabled={disabled}
      title={`Start a Pro trial for ${email}?`}
      description={closing.wrap(
        `This starts a new 30-day Pro trial from now. It skips the first-order check, the block for a trial already used and the rule that a vendor who has had a paid plan gets none. A trial that is already running is left as it is. While a subscription is giving them access, the trial adds nothing and its 30 days still run. ${saved}Your reason, at least 3 characters, is saved with the new trial and in the activity log.`,
      )}
      confirmLabel="Start trial"
      pendingLabel="Starting…"
      onAction={async ({ reason }) => {
        if (closing.hasSucceeded()) return;
        const res = await overrideTrialAction({
          email,
          reason: reason ?? "",
          paynowUen: uenValue,
        });
        if (res.success) {
          closing.succeed();
          toast.success("Trial started");
        } else {
          toast.error(res.error);
        }
        return res;
      }}
    />
  );
}
