"use client";
import { useState } from "react";
import { toast } from "sonner";
import { AdminActionDialog, formatMoney } from "@merqo/ui";
import { Input, Label } from "@merqo/ui/primitives";
import { admin } from "@/lib/admin-manifest";
import { dollarsToCents, MAX_AMOUNT_CENTS } from "@/lib/entitlements/revenue";
import { useAfterClose } from "../use-after-close";
import { formatDay } from "../vendors/[id]/format-day";
import { setRevenueCapAction } from "./payment-actions";

const REASON_SAVED =
  "Your reason is saved with this action in the activity log.";

export function RevenueCapForm({
  capDollars,
  windowStart,
  defaultWindowStart,
}: {
  capDollars: string;
  windowStart: string | null;
  defaultWindowStart: string;
}) {
  const [cap, setCap] = useState(capDollars);
  const [start, setStart] = useState(windowStart ?? "");

  const typed = cap.trim();
  const cents = typed === "" ? null : dollarsToCents(typed);
  const valid =
    typed === "" || (cents !== null && cents > 0 && cents <= MAX_AMOUNT_CENTS);
  const from = start
    ? formatDay(start)
    : `${formatDay(defaultWindowStart)} (the default while Counting from is empty)`;
  const saved =
    cents === null ? "Saves no cap" : `Saves a cap of ${formatMoney(cents)}`;

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      className="mt-4 flex flex-wrap items-end gap-3"
    >
      <div className="space-y-1.5">
        <Label htmlFor="revenue-cap">Cap (S$)</Label>
        <Input
          id="revenue-cap"
          inputMode="decimal"
          placeholder="No cap"
          className="min-h-11"
          value={cap}
          onChange={(e) => setCap(e.target.value)}
          aria-invalid={!valid}
          aria-describedby={valid ? undefined : "revenue-cap-hint"}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="revenue-window">
          Counting from (default {defaultWindowStart})
        </Label>
        <Input
          id="revenue-window"
          type="date"
          className="min-h-11"
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </div>
      <SaveCapButton
        cap={typed}
        windowStart={start}
        disabled={!valid}
        sentence={`${saved}, counting payments from ${from}. It changes the figures on this page and blocks no payments. ${REASON_SAVED}`}
      />
      <ClearCapButton windowStart={start} onCleared={() => setCap("")} />
      {!valid && (
        <p
          id="revenue-cap-hint"
          className="w-full text-sm text-muted-foreground"
        >
          Enter a cap above 0 with up to 2 decimals, or leave it empty for no
          cap.
        </p>
      )}
    </form>
  );
}

function SaveCapButton({
  cap,
  windowStart,
  disabled,
  sentence,
}: {
  cap: string;
  windowStart: string;
  disabled: boolean;
  sentence: string;
}) {
  const closing = useAfterClose(() => {});
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.billing.set-revenue-cap"]}
      triggerLabel="Save"
      triggerVariant="default"
      className="min-h-11"
      disabled={disabled}
      title="Save the revenue cap?"
      description={closing.wrap(sentence)}
      confirmLabel="Save cap settings"
      pendingLabel="Saving…"
      onAction={async ({ reason }) => {
        if (closing.hasSucceeded()) return;
        const res = await setRevenueCapAction({ cap, windowStart, reason });
        if (res.success) {
          closing.succeed();
          toast.success("Revenue settings saved");
        } else {
          toast.error(res.error);
        }
        return res;
      }}
    />
  );
}

// Clearing saves the window start as the form holds it, so the dialog says so.
function ClearCapButton({
  windowStart,
  onCleared,
}: {
  windowStart: string;
  onCleared: () => void;
}) {
  const closing = useAfterClose(() => {});
  const start = windowStart
    ? formatDay(windowStart)
    : "empty (the default, 1 January each year)";
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.billing.set-revenue-cap"]}
      triggerLabel="Clear cap"
      className="min-h-11"
      title="Clear the revenue cap?"
      description={closing.wrap(
        `Saves no cap, so revenue is measured against none. Counting from is saved too, as ${start}, even if you have not saved that change. ${REASON_SAVED}`,
      )}
      confirmLabel="Clear cap"
      pendingLabel="Clearing…"
      onAction={async ({ reason }) => {
        if (closing.hasSucceeded()) return;
        const res = await setRevenueCapAction({
          cap: "",
          windowStart,
          reason,
        });
        if (res.success) {
          closing.succeed();
          onCleared();
          toast.success("Revenue settings saved");
        } else {
          toast.error(res.error);
        }
        return res;
      }}
    />
  );
}
