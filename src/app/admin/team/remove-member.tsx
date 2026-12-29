"use client";
import { toast } from "sonner";
import { AdminActionDialog } from "@merqo/ui";
import { admin } from "@/lib/admin-manifest";
import { useAfterClose } from "../use-after-close";
import { removeTeamMemberAction } from "./actions";

export function RemoveMember({
  userId,
  label,
}: {
  userId: string;
  label: string;
}) {
  const closing = useAfterClose(() => {});
  return (
    // The dialog's trigger takes no accessible name of its own, so the group
    // says which member each Remove button is for.
    <div
      role="group"
      aria-label={`Remove ${label} from the team`}
      className="shrink-0"
    >
      <AdminActionDialog
        capability={admin.capabilities["merqo.team.remove"]}
        triggerLabel="Remove"
        className="min-h-11 min-w-11 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
        title={`Remove ${label} from the team?`}
        description={closing.wrap(
          "They lose access to the whole admin, including vendors, billing and this team list. Their merqo account stays, and you can add them again. Your reason is saved with this action in the activity log.",
        )}
        confirmLabel="Remove"
        pendingLabel="Removing…"
        onAction={async ({ reason }) => {
          if (closing.hasSucceeded()) return;
          const res = await removeTeamMemberAction({ userId, reason });
          if (res.success) {
            closing.succeed();
            toast.success(`Removed ${label} from the team`);
          } else {
            toast.error(res.error);
          }
          return res;
        }}
      />
    </div>
  );
}
