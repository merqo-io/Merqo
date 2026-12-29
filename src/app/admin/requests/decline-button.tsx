"use client";
import { AdminActionDialog } from "@merqo/ui";
import { toast } from "sonner";
import { admin } from "@/lib/admin-manifest";
import { planLabel } from "@/lib/pricing/format";
import type { RequestKind } from "@/lib/subscription-requests";
import { useAfterClose } from "../use-after-close";
import { declineRequestAction } from "./actions";

export function DeclineButton({
  requestId,
  email,
  kind,
  planSlug,
}: {
  requestId: string;
  email: string;
  kind: RequestKind;
  planSlug: string;
}) {
  const closing = useAfterClose(() => {});
  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.subscription-request.decline"]}
      triggerLabel="Decline request"
      className="min-h-11 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
      title={`Decline the ${kind} request from ${email}?`}
      description={closing.wrap(
        `Their request names ${planLabel(planSlug)}. Declining closes it and does not change their plan. They can ask again later. This is recorded in the activity log.`,
      )}
      confirmLabel="Decline"
      cancelLabel="Keep request"
      pendingLabel="Declining…"
      onAction={async () => {
        if (closing.hasSucceeded()) return;
        const res = await declineRequestAction({ requestId });
        if (res.success) {
          closing.succeed();
          toast.success(`Declined the request from ${email}`);
        } else {
          toast.error(res.error);
        }
        return res;
      }}
    />
  );
}
