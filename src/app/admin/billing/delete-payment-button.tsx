"use client";
import { toast } from "sonner";
import { AdminActionDialog, formatMoney } from "@merqo/ui";
import { admin } from "@/lib/admin-manifest";
import type { PaymentRow } from "@/lib/entitlements/ledger";
import { formatDay } from "../vendors/[id]/format-day";
import { deletePaymentAction } from "./payment-actions";

export function DeletePaymentButton({
  payment,
  email,
}: {
  payment: PaymentRow;
  email?: string;
}) {
  const amount = formatMoney(payment.amountCents);
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.payment.delete"]}
      triggerLabel="Delete payment"
      triggerVariant="outline"
      className="min-h-11 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
      title="Delete this payment?"
      description={`${amount} received on ${formatDay(payment.receivedOn)} is removed from the ledger and the running total. Your reason is saved with this action in the activity log.`}
      confirmPhrase={payment.vendorEmail ?? amount}
      confirmLabel="Delete"
      pendingLabel="Deleting…"
      onAction={async ({ reason }) => {
        const res = await deletePaymentAction({
          id: payment.id,
          email,
          reason,
        });
        if (res.success) toast.success("Payment deleted");
        return res;
      }}
    />
  );
}
