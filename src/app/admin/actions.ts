"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAdminAction } from "@/lib/admin-runner";
import { requireMerqoTeam } from "@/lib/team";
// eslint-disable-next-line no-restricted-imports -- no client role can write these tables; each action is gated by requireMerqoTeam
import { createServiceClient } from "@/lib/supabase/server";
import type { ActionResult } from "@merqo/ui/kit-api";

/** Mark a hub-level support message resolved. Team-gated; writes via the
 *  service client since resolving isn't the submitter's own action. */
export async function resolveSupportMessageAction(
  id: string,
): Promise<ActionResult> {
  await requireMerqoTeam();
  // Checked before the runner so a malformed id never reaches the audit log.
  if (!z.guid().safeParse(id).success) {
    return { success: false, error: "Could not resolve" };
  }
  return runAdminAction("merqo.support.resolve", { targetId: id }, async () => {
    const supabase = await createServiceClient();
    const { error } = await supabase
      .from("support_messages")
      .update({ status: "resolved" })
      .eq("id", id);
    if (error) {
      console.error("resolveSupportMessageAction failed", error.message);
      return { success: false, error: "Could not resolve" };
    }
    revalidatePath("/admin");
    return { success: true };
  });
}
