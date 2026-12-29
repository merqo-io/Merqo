"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@merqo/ui/kit-api";
import { requireMerqoTeam } from "@/lib/team";
import { runAdminAction } from "@/lib/admin-runner";
import { findVendorId } from "@/lib/entitlements/store";
import { setRevenueConfig } from "@/lib/entitlements/billing-config";
import {
  PAYMENT_METHODS,
  deletePayment,
  findPayment,
  insertPayment,
} from "@/lib/entitlements/ledger";
import { MAX_AMOUNT_CENTS, dollarsToCents } from "@/lib/entitlements/revenue";

const GENERIC_ERROR = "Could not save that. Try again.";

const cents = z
  .string()
  .transform((v) => dollarsToCents(v))
  .pipe(
    z
      .number()
      .int()
      .positive()
      .max(MAX_AMOUNT_CENTS, "That amount is too large."),
  );

const capSchema = z.object({
  cap: z.union([z.literal(""), cents]),
  windowStart: z.union([z.literal(""), z.iso.date()]),
  reason: z.string().optional(),
});

const paymentSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  amount: cents,
  date: z.iso.date(),
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(200),
  note: z.string().trim().max(500),
});

function refresh(vendorId?: string): void {
  revalidatePath("/admin/billing");
  if (vendorId) revalidatePath(`/admin/vendors/${vendorId}`);
}

// The write has committed by now, so a failure here must not be reported or
// audited as a failed action.
function refreshAfterWrite(vendorId?: string): void {
  try {
    refresh(vendorId);
  } catch (err) {
    console.error("payment actions: refresh failed", err);
  }
}

/** Set or clear the revenue cap (entered in dollars) and the window start. */
export async function setRevenueCapAction(
  input: z.input<typeof capSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = capSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Enter a cap above 0 and a valid date." };
  }
  const capCents = parsed.data.cap === "" ? null : parsed.data.cap;
  const windowStart = parsed.data.windowStart || null;
  return runAdminAction(
    "merqo.billing.set-revenue-cap",
    {
      targetId: null,
      reason: parsed.data.reason,
      detail: { cap_set: capCents !== null, window_start: windowStart },
    },
    async () => {
      try {
        await setRevenueConfig({ capCents, windowStart });
      } catch (err) {
        console.error("setRevenueCapAction failed", err);
        return { success: false, error: GENERIC_ERROR };
      }
      refreshAfterWrite();
      return { success: true };
    },
  );
}

/** Record a payment received from a vendor, looked up by email. */
export async function recordPaymentAction(
  input: z.input<typeof paymentSchema>,
): Promise<ActionResult> {
  const { user } = await requireMerqoTeam();
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: "Check the email, amount (up to 2 decimals) and date.",
    };
  }
  const { email, amount, date, method, reference, note } = parsed.data;
  let vendorId: string | null;
  try {
    vendorId = await findVendorId(email);
  } catch (err) {
    console.error("recordPaymentAction failed", err);
    return { success: false, error: GENERIC_ERROR };
  }
  if (!vendorId) {
    return { success: false, error: "That vendor has no Merqo account yet." };
  }
  return runAdminAction(
    "merqo.payment.record",
    {
      targetId: vendorId,
      detail: { amount_cents: amount, received_on: date, method },
    },
    async () => {
      try {
        await insertPayment({
          vendorId,
          amountCents: amount,
          receivedOn: date,
          method,
          reference: reference || null,
          note: note || null,
          recordedBy: user.id,
        });
      } catch (err) {
        console.error("recordPaymentAction failed", err);
        return { success: false, error: GENERIC_ERROR };
      }
      refreshAfterWrite(vendorId);
      return { success: true };
    },
  );
}

const deleteSchema = z.object({
  id: z.uuid(),
  email: z.string().optional(),
  reason: z.string().optional(),
});

/** Remove a payment from the ledger. */
export async function deletePaymentAction(
  input: z.input<typeof deleteSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = deleteSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: GENERIC_ERROR };
  const { id, reason } = parsed.data;
  let existing: Awaited<ReturnType<typeof findPayment>>;
  try {
    existing = await findPayment(id);
  } catch (err) {
    console.error("deletePaymentAction failed", err);
    return { success: false, error: GENERIC_ERROR };
  }
  if (!existing) return { success: false, error: "Payment not found" };
  const { vendorId, amountCents, receivedOn } = existing;
  return runAdminAction(
    "merqo.payment.delete",
    {
      targetId: vendorId,
      reason,
      detail: {
        payment_id: id,
        amount_cents: amountCents,
        received_on: receivedOn,
      },
    },
    async () => {
      try {
        await deletePayment(id);
      } catch (err) {
        console.error("deletePaymentAction failed", err);
        return { success: false, error: GENERIC_ERROR };
      }
      refreshAfterWrite(vendorId ?? undefined);
      return { success: true };
    },
  );
}
