"use client";
import { useState } from "react";
import { toast } from "sonner";
import { useAsyncAction } from "@/hooks/use-async-action";
import { Button, Input, Label } from "@merqo/ui/primitives";
import { ConfirmAdminAction } from "../../confirm-admin-action";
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
  const [reason, setReason] = useState("");

  const uenValue = uen.trim() === "" ? undefined : uen;

  function check() {
    if (pending) return;
    run(async () => {
      const res = await checkFirstOrderAction({ email, paynowUen: uenValue });
      if (res.success) toast.success(res.message);
      else toast.error(res.error);
    });
  }

  function saveUen() {
    if (pending) return;
    run(async () => {
      const res = await setTrialUenAction({ email, paynowUen: uen });
      if (res.success) toast.success(res.message);
      else toast.error(res.error);
    });
  }

  async function override() {
    const res = await overrideTrialAction({
      email,
      reason,
      paynowUen: uenValue,
    });
    if (res.success) setReason("");
    return res;
  }

  return (
    <div className="mt-4 space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="trial-uen">PayNow / UEN</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            id="trial-uen"
            value={uen}
            onChange={(e) => setUen(e.target.value)}
            maxLength={12}
            className="w-48"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={saveUen}
            disabled={pending || uenValue === undefined}
          >
            Save and re-check
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={check}
            disabled={pending}
          >
            Check first order
          </Button>
        </div>
      </div>

      {canOverride && (
        <div className="space-y-1.5">
          <Label htmlFor="trial-reason">Override reason</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="trial-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              required
              className="min-w-0 flex-1 basis-48"
            />
            <ConfirmAdminAction
              trigger={
                <Button
                  type="button"
                  size="sm"
                  disabled={pending || reason.trim() === ""}
                >
                  Override and start trial
                </Button>
              }
              title={<>Start a trial for {email}?</>}
              description={
                <>
                  This skips the first-order check and starts their 30-day Pro
                  trial now.
                </>
              }
              action={override}
              successMessage="Trial started"
              confirmLabel="Start trial"
              pendingLabel="Starting…"
              destructive={false}
            />
          </div>
          {reason.trim() === "" && (
            <p className="text-xs text-muted-foreground">
              Enter a reason to enable the override.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
