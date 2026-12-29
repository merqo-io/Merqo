"use client";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { AdminActionDialog, formatMoney } from "@merqo/ui";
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
import { dollarsToCents, MAX_AMOUNT_CENTS } from "@/lib/entitlements/revenue";
import { useAfterClose } from "../use-after-close";
import { formatDay } from "../vendors/[id]/format-day";
import { recordPaymentAction } from "./payment-actions";

const METHODS = [
  { value: "paynow", label: "PayNow" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "other", label: "Other" },
] as const;

type Method = (typeof METHODS)[number]["value"];

export function PaymentForm({
  fixedEmail,
  today,
}: {
  fixedEmail?: string;
  today: string;
}) {
  const [email, setEmail] = useState(fixedEmail ?? "");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState<Method>("paynow");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  const cents = dollarsToCents(amount);
  const vendor = email.trim().toLowerCase();
  const valid =
    z.email().safeParse(vendor).success &&
    cents !== null &&
    cents > 0 &&
    cents <= MAX_AMOUNT_CENTS &&
    date !== "";
  const methodLabel = METHODS.find((m) => m.value === method)?.label;

  const closing = useAfterClose(() => {
    setAmount("");
    setReference("");
    setNote("");
  });

  async function record() {
    if (closing.hasSucceeded()) return;
    const res = await recordPaymentAction({
      email,
      amount,
      date,
      method,
      reference,
      note,
    });
    if (res.success) {
      toast.success("Payment recorded");
      closing.succeed();
    }
    return res;
  }

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      aria-label="Record a payment"
      className="mt-4 grid gap-3 sm:grid-cols-3"
    >
      {!fixedEmail && (
        <div className="space-y-1.5">
          <Label htmlFor="payment-email">Vendor email</Label>
          <Input
            id="payment-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="payment-amount">Amount (S$)</Label>
        <Input
          id="payment-amount"
          inputMode="decimal"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="payment-date">Received on</Label>
        <Input
          id="payment-date"
          type="date"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="payment-method">Method</Label>
        <Select value={method} onValueChange={(v) => setMethod(v as Method)}>
          <SelectTrigger id="payment-method">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {METHODS.map((m) => (
              <SelectItem key={m.value} value={m.value}>
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="payment-reference">Reference</Label>
        <Input
          id="payment-reference"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="payment-note">Note</Label>
        <Input
          id="payment-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <div className="sm:col-span-3">
        <AdminActionDialog
          capability={admin.capabilities["merqo.payment.record"]}
          triggerVariant="default"
          title="Record this payment?"
          description={closing.wrap(
            valid &&
              `Record ${formatMoney(cents)} received from ${vendor} on ${formatDay(date)} by ${methodLabel}.`,
          )}
          pendingLabel="Recording…"
          disabled={!valid}
          className="min-h-11"
          onAction={record}
        />
      </div>
    </form>
  );
}
