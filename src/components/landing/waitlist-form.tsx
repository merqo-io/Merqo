"use client";
import { useActionState } from "react";
import { AsyncSubmitButton } from "@merqo/ui";
import {
  Checkbox,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@merqo/ui/primitives";
import { ArrowRight, Check } from "lucide-react";
import { joinKitWaitlist } from "@/app/actions/waitlist";
import { WAITLIST_IDLE } from "@/lib/waitlist-state";
import { UPDATES_OPT_IN_WORDING } from "@/lib/waitlist-consent";

/** Email capture for an early-access kit. Works as a plain form action. */
export function WaitlistForm({
  kits,
  initialSlug,
}: {
  kits: { slug: string; name: string }[];
  /** Empty string leaves the select on its placeholder. */
  initialSlug: string;
}) {
  const [state, action, pending] = useActionState(
    joinKitWaitlist,
    WAITLIST_IDLE,
  );

  if (state.status === "success") {
    return (
      <p
        role="status"
        className="flex items-center gap-2 text-sm font-medium text-primary"
      >
        <Check className="size-4 shrink-0" />
        {state.message}
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="waitlist-kit">Kit</Label>
        <Select name="slug" required defaultValue={initialSlug}>
          <SelectTrigger id="waitlist-kit" className="w-full">
            <SelectValue placeholder="Choose a kit" />
          </SelectTrigger>
          <SelectContent>
            {kits.map((k) => (
              <SelectItem key={k.slug} value={k.slug}>
                {k.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="waitlist-email">Email</Label>
        <Input
          id="waitlist-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@business.com"
        />
      </div>
      <p className="text-sm text-muted-foreground">
        We may email you about this kit.
      </p>
      <div className="flex items-start gap-2 text-sm">
        <Checkbox
          id="waitlist-updates"
          name="updatesOptIn"
          className="mt-0.5"
        />
        <Label htmlFor="waitlist-updates" className="font-normal">
          {UPDATES_OPT_IN_WORDING}
        </Label>
      </div>
      {state.status === "error" && (
        <p role="alert" className="text-xs text-destructive">
          {state.message}
        </p>
      )}
      <AsyncSubmitButton
        pending={pending}
        pendingChildren="Joining…"
        className="self-start"
      >
        Join the waitlist
        <ArrowRight className="size-4" />
      </AsyncSubmitButton>
    </form>
  );
}
