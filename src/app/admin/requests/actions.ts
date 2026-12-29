"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireMerqoTeam } from "@/lib/team";
import { runAdminAction } from "@/lib/admin-runner";
import type { ActionResult } from "@merqo/ui/kit-api";
import { closeRequest } from "@/lib/subscription-requests";

const declineSchema = z.object({ requestId: z.string().uuid() });

export async function declineRequestAction(
  input: z.input<typeof declineSchema>,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = declineSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Pick a request." };
  const { requestId } = parsed.data;
  return runAdminAction(
    "merqo.subscription-request.decline",
    { targetId: requestId },
    async ({ actorId }) => {
      try {
        if (!(await closeRequest(requestId, "declined", actorId))) {
          return {
            success: false,
            error: "That request is already closed.",
          };
        }
      } catch (err) {
        console.error("declineRequestAction failed", err);
        return {
          success: false,
          error: "Couldn't decline that request. Try again.",
        };
      }
      // The request is closed by now, so a failed refresh is not a failure.
      try {
        revalidatePath("/admin/requests");
      } catch (err) {
        console.error("declineRequestAction: refresh failed", err);
      }
      return { success: true };
    },
  );
}
