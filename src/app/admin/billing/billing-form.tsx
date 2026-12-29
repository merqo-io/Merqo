"use client";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { AdminActionDialog } from "@merqo/ui";
import { Input, Label } from "@merqo/ui/primitives";
import { admin } from "@/lib/admin-manifest";
import { founderCloseDate } from "@/lib/entitlements/founder";
import { useAfterClose } from "../use-after-close";
import { formatDay } from "../vendors/[id]/format-day";
import { setBillingOpensAtAction } from "./actions";

export function BillingOpenForm({ current }: { current: string | null }) {
  const [date, setDate] = useState(current ?? "");
  const valid = z.iso.date().safeParse(date).success;

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      className="mt-4 flex flex-wrap items-end gap-3"
    >
      <div className="space-y-1.5">
        <Label htmlFor="billing-opens">Billing opens on</Label>
        <Input
          id="billing-opens"
          type="date"
          className="min-h-11"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-describedby={valid ? undefined : "billing-opens-hint"}
        />
      </div>
      <SaveDateButton date={date} valid={valid} />
      {current && <ClearDateButton onCleared={() => setDate("")} />}
      {!valid && (
        <p
          id="billing-opens-hint"
          className="w-full text-sm text-muted-foreground"
        >
          Pick a date to save it.
        </p>
      )}
    </form>
  );
}

function savedDateSentence(date: string): string {
  const closes = founderCloseDate(`${date}T00:00:00+08:00`);
  if (!closes) return "";
  return `Billing opens on ${formatDay(date)}. The founder offer's closing date becomes ${formatDay(closes.getTime())}, 60 days later; it also closes once every founder spot is taken. This is recorded in the activity log.`;
}

function SaveDateButton({ date, valid }: { date: string; valid: boolean }) {
  const closing = useAfterClose(() => {});
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.billing.set-opens-at"]}
      triggerLabel="Save date"
      triggerVariant="default"
      className="min-h-11"
      disabled={!valid}
      title="Save the billing open date?"
      description={closing.wrap(valid ? savedDateSentence(date) : "")}
      confirmLabel="Save date"
      pendingLabel="Saving…"
      onAction={async () => {
        if (closing.hasSucceeded()) return;
        const res = await setBillingOpensAtAction({ date });
        if (res.success) {
          closing.succeed();
          toast.success("Billing open date saved");
        } else {
          toast.error(res.error);
        }
        return res;
      }}
    />
  );
}

// Lives only while a date is saved, so its guard goes with it.
function ClearDateButton({ onCleared }: { onCleared: () => void }) {
  const closing = useAfterClose(() => {});
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.billing.set-opens-at"]}
      triggerLabel="Clear date"
      className="min-h-11"
      title="Clear the billing open date?"
      description={closing.wrap(
        "The founder offer then has no closing date, so it is open whenever founder spots are left. This is recorded in the activity log.",
      )}
      confirmLabel="Clear date"
      pendingLabel="Clearing…"
      onAction={async () => {
        if (closing.hasSucceeded()) return;
        const res = await setBillingOpensAtAction({ date: null });
        if (res.success) {
          closing.succeed();
          onCleared();
          toast.success("Billing open date cleared");
        } else {
          toast.error(res.error);
        }
        return res;
      }}
    />
  );
}
