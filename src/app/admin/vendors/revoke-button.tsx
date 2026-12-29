"use client";
import { toast } from "sonner";
import { AdminActionDialog } from "@merqo/ui";
import { admin } from "@/lib/admin-manifest";
import { useAfterClose } from "../use-after-close";
import { revokeKitAction } from "./actions";

export function RevokeButton({ email, slug }: { email: string; slug: string }) {
  const closing = useAfterClose(() => {});

  return (
    <AdminActionDialog
      capability={admin.capabilities["merqo.kit-access.revoke"]}
      triggerLabel={`Revoke ${slug}`}
      triggerVariant="ghost"
      className="min-h-11 min-w-11 text-muted-foreground hover:text-foreground"
      title={`Revoke ${slug} from ${email}?`}
      description={closing.wrap(
        `This deletes this email's ${slug} entry in Merqo: active access, a waitlist place or a pending setup. It does not cancel a subscription, event pass or trial, or delete anything inside ${slug}. If ${slug} is live and still reports them as an active vendor, the entry comes back when their Merqo dashboard next checks the kits. Your reason is saved with this action in the activity log.`,
      )}
      consequence={`While the entry is gone, they cannot ask for a ${slug} plan change from their Merqo dashboard.`}
      confirmLabel="Revoke"
      pendingLabel="Revoking…"
      onAction={async ({ reason }) => {
        if (closing.hasSucceeded()) return;
        const data = new FormData();
        data.set("email", email);
        data.set("slug", slug);
        data.set("reason", reason ?? "");
        const res = await revokeKitAction(data);
        if (res.success) {
          closing.succeed();
          toast.success(`Revoked ${slug} from ${email}`);
        } else {
          toast.error(res.error);
        }
        return res;
      }}
    />
  );
}
