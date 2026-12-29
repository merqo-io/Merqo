"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import type { ActionResult } from "@merqo/ui/kit-api";
import { requireMerqoTeam } from "@/lib/team";
import { addTeamMemberByEmail, removeTeamMember } from "@/lib/admin";
import { runAdminAction } from "@/lib/admin-runner";
import { findVendorId } from "@/lib/entitlements/store";

const NO_ACCOUNT =
  "No Merqo account for that email yet, they must sign in once first.";
const ADD_FAILED = "Could not add that team member. Try again.";

const addSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  reason: z.string().optional(),
});
const removeSchema = z.object({
  // Lower-cased so the self-removal guard, the log and the delete agree: the
  // database matches an id in any case.
  userId: z.guid().toLowerCase(),
  reason: z.string().optional(),
});

// Runs after any write attempt, since one that threw may still have been saved.
// A failed refresh must not change what the action reports or logs.
function refreshAfterWrite(): void {
  try {
    revalidatePath("/admin/team");
  } catch (err) {
    console.error("team actions: refresh failed", err);
  }
}

export async function removeTeamMemberAction(
  input: z.input<typeof removeSchema>,
): Promise<ActionResult> {
  const { user } = await requireMerqoTeam();
  const parsed = removeSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Missing member reference." };
  }
  const { userId, reason } = parsed.data;
  // Guard against locking yourself out of the operator surface.
  if (userId === user.id.toLowerCase()) {
    return { success: false, error: "You can't remove yourself." };
  }
  return runAdminAction(
    "merqo.team.remove",
    { targetId: userId, reason },
    async () => {
      try {
        await removeTeamMember(userId);
      } catch (err) {
        console.error("removeTeamMember failed", err);
        refreshAfterWrite();
        return {
          success: false,
          error: "Could not remove that team member. Try again.",
        };
      }
      refreshAfterWrite();
      return { success: true };
    },
  );
}

export async function addTeamMemberAction(
  input: z.input<typeof addSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Enter a valid email address." };
  }
  const { email, reason } = parsed.data;
  // Looked up before the runner, which writes its first row ahead of the
  // change: an address with no account must not reach the log.
  let userId: string | null;
  try {
    userId = await findVendorId(email);
  } catch (err) {
    console.error("addTeamMemberByEmail failed", err);
    return { success: false, error: ADD_FAILED };
  }
  if (!userId) return { success: false, error: NO_ACCOUNT };
  return runAdminAction(
    "merqo.team.add",
    { targetId: userId, reason, detail: { email } },
    async () => {
      try {
        if (!(await addTeamMemberByEmail(email))) {
          return { success: false, error: NO_ACCOUNT };
        }
      } catch (err) {
        console.error("addTeamMemberByEmail failed", err);
        refreshAfterWrite();
        return { success: false, error: ADD_FAILED };
      }
      refreshAfterWrite();
      return { success: true };
    },
  );
}
