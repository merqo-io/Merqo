"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@merqo/ui/kit-api";
import { requireMerqoTeam } from "@/lib/team";
import { runAdminAction } from "@/lib/admin-runner";
import { setBillingOpensAt } from "@/lib/entitlements/billing-config";

const inputSchema = z.object({
  date: z.iso.date().nullable(),
});

// The write has committed by now, so a failure here must not be reported as a
// failed action.
function refreshAfterWrite(): void {
  try {
    revalidatePath("/admin/billing");
    revalidatePath("/waitlist");
  } catch (err) {
    console.error("setBillingOpensAtAction: refresh failed", err);
  }
}

/** Set the billing open date (a Singapore calendar day), or clear it. */
export async function setBillingOpensAtAction(
  input: z.input<typeof inputSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Pick a valid date." };
  const iso = parsed.data.date
    ? new Date(`${parsed.data.date}T00:00:00+08:00`).toISOString()
    : null;
  return runAdminAction(
    "merqo.billing.set-opens-at",
    { targetId: null, detail: { billing_opens_at: iso } },
    async () => {
      try {
        await setBillingOpensAt(iso);
      } catch (err) {
        console.error("setBillingOpensAtAction failed", err);
        return { success: false, error: "Could not save that. Try again." };
      }
      refreshAfterWrite();
      return { success: true };
    },
  );
}
