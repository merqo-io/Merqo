"use server";
import { z } from "zod";
import { requireMerqoTeam } from "@/lib/team";
import { grantKit, revokeKit } from "@/lib/admin";
import { runAdminAction } from "@/lib/admin-runner";
import type { ActionResult } from "@merqo/ui/kit-api";
import { refresh } from "./[id]/subscription-follow-ups";

const INVALID = "Enter a valid email and kit.";

const grantSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  slug: z.string().trim().min(1),
});

function parseGrant(formData: FormData) {
  return grantSchema.safeParse({
    email: formData.get("email"),
    slug: formData.get("slug"),
  });
}

// The rows have no target: the email may have no account yet, so the Activity
// log finds them by `detail.email`.
export async function grantKitAction(
  formData: FormData,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = parseGrant(formData);
  if (!parsed.success) return { success: false, error: INVALID };
  const { email, slug } = parsed.data;
  return runAdminAction(
    "merqo.kit-access.grant",
    { targetId: null, detail: { email, slug } },
    async () => {
      try {
        await grantKit(email, slug);
      } catch (err) {
        console.error("grantKitAction failed", err);
        return { success: false, error: "Could not grant access. Try again." };
      }
      refresh("/admin/vendors");
      return { success: true };
    },
  );
}

export async function revokeKitAction(
  formData: FormData,
): Promise<ActionResult> {
  await requireMerqoTeam();
  const parsed = parseGrant(formData);
  if (!parsed.success) return { success: false, error: INVALID };
  const { email, slug } = parsed.data;
  const reason = formData.get("reason");
  return runAdminAction(
    "merqo.kit-access.revoke",
    {
      targetId: null,
      reason: typeof reason === "string" ? reason : undefined,
      detail: { email, slug },
    },
    async () => {
      try {
        await revokeKit(email, slug);
      } catch (err) {
        console.error("revokeKitAction failed", err);
        return { success: false, error: "Could not revoke access. Try again." };
      }
      refresh("/admin/vendors");
      return { success: true };
    },
  );
}
