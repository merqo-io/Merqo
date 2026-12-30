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

// Must match the pattern trial-actions.ts accepts: a "use server" module cannot
// export it.
const UEN_PATTERN = /^[A-Z0-9]{8,12}$/;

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
  const uenValid = uenShown !== null && UEN_PATTERN.test(uenShown);
  const uenInvalid = uenShown !== null && !uenValid;
  const blankAllows = canOverride ? "check or override" : "check";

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
            aria-describedby={uenValid ? undefined : "trial-uen-hint"}
            aria-invalid={uenInvalid}
          />
          <SaveUenButton
            email={email}
            uen={uen}
            shown={uenShown}
            disabled={pending || !uenValid}
          />
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={check}
            disabled={pending || uenInvalid}
          >
            Check first order
          </Button>
        </div>
        {!uenValid && (
          <p id="trial-uen-hint" className="text-sm text-muted-foreground">
            Enter 8 to 12 letters or digits to save
            {uenInvalid
              ? `, or clear the field to ${blankAllows} without one.`
              : "."}
          </p>
        )}
      </div>

      {canOverride && (
        <OverrideButton
          email={email}
          uenValue={uenValue}
          shown={uenShown}
          disabled={pending || uenInvalid}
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
        `Saves ${shown} on their trial. With no trial, nothing is saved. An Active trial is blocked, ending its Pro access, if another account's trial used their email, this number or their PayNow mobile. Paid plans are not affected. This is recorded in the activity log.`,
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
  const saved = shown ? `PayNow/UEN ${shown} is saved on it. ` : "";
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.trial.override"]}
      triggerLabel="Override and start trial"
      triggerVariant="default"
      className="min-h-11"
      disabled={disabled}
      title={`Start a Pro trial for ${email}?`}
      description={closing.wrap(
        `Starts a 30-day Pro trial now, skipping the first-order, already-used and paid-before checks. A running trial is left unchanged. While a subscription gives them access, the trial adds nothing and its days still run. ${saved}Your reason, at least 3 characters, is saved with the trial and in the activity log.`,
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
