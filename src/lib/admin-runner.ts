import { createAdminAction } from "@merqo/ui/admin";
import { admin } from "@/lib/admin-manifest";
import { createServiceClient } from "@/lib/supabase/server";
import { requireMerqoTeam } from "@/lib/team";

/** The one way a capability runs: team access check, then the audit rules. */
export const runAdminAction = createAdminAction({
  manifest: admin,
  requireAdmin: async () => (await requireMerqoTeam()).user.id,
  audit: createServiceClient,
});
