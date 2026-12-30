"use client";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { AdminActionDialog } from "@merqo/ui";
import { Input } from "@merqo/ui/primitives";
import { admin } from "@/lib/admin-manifest";
import { useAfterClose } from "../use-after-close";
import { addTeamMemberAction } from "./actions";

export function AddTeamForm() {
  const [email, setEmail] = useState("");
  const address = email.trim().toLowerCase();
  const ready = z.email().safeParse(address).success;
  const invalid = address !== "" && !ready;
  const closing = useAfterClose(() => setEmail(""));

  return (
    <div>
      <form
        onSubmit={(e) => e.preventDefault()}
        className="flex flex-col gap-2 sm:flex-row sm:items-start"
      >
        <label htmlFor="team-email" className="sr-only">
          Team member email
        </label>
        <Input
          id="team-email"
          type="email"
          autoComplete="off"
          placeholder="person@merqo.io"
          className="min-h-11 sm:max-w-xs"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={invalid}
          aria-describedby={invalid ? "team-email-hint" : undefined}
        />
        <AdminActionDialog
          capability={admin.capabilities["merqo.team.add"]}
          triggerLabel="Add member"
          triggerVariant="default"
          className="min-h-11"
          disabled={!ready}
          title={`Add ${address} to the team?`}
          description={closing.wrap(
            "They can see and change the whole admin, including billing and this team list. Opening it needs two-step sign-in, which they set up then if they have none. Your reason is saved with this action in the activity log.",
          )}
          confirmLabel="Add member"
          pendingLabel="Adding…"
          onAction={async ({ reason }) => {
            if (closing.hasSucceeded()) return;
            const res = await addTeamMemberAction({ email: address, reason });
            if (res.success) {
              closing.succeed();
              toast.success(`Added ${address} to the team.`);
            } else {
              toast.error(res.error);
            }
            return res;
          }}
        />
      </form>
      {invalid && (
        <p id="team-email-hint" className="mt-2 text-sm text-muted-foreground">
          Enter a valid email address to add a member.
        </p>
      )}
    </div>
  );
}
