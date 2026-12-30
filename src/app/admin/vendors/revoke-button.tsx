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
        `Deletes this email's ${slug} entry in Merqo (access, waitlist or setup). Subscriptions, passes, trials and ${slug} data stay. If ${slug} is live and still reports them active, the entry returns when their dashboard next checks the kits. Your reason is saved in the activity log.`,
      )}
      consequence={`While it is gone, they cannot ask Merqo to upgrade or cancel from their ${slug} card.`}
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
