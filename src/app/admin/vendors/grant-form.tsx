"use client";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { AdminActionDialog } from "@merqo/ui";
import { grantKitAction } from "./actions";
import type { ProductOption } from "@/lib/admin";
import { admin } from "@/lib/admin-manifest";
import { useAfterClose } from "../use-after-close";
import {
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@merqo/ui/primitives";

export function GrantForm({
  products,
  defaultEmail,
}: {
  products: ProductOption[];
  defaultEmail?: string;
}) {
  const [email, setEmail] = useState(defaultEmail ?? "");
  const [slug, setSlug] = useState(products[0]?.slug ?? "");
  const closing = useAfterClose(() => setEmail(""));
  const kit = products.find((p) => p.slug === slug)?.name ?? slug;
  // Only holds back an unfinished address; the server does the real check.
  const ready = slug !== "" && z.email().safeParse(email.trim()).success;

  async function grant() {
    if (closing.hasSucceeded()) return;
    const formData = new FormData();
    formData.set("email", email);
    formData.set("slug", slug);
    const res = await grantKitAction(formData);
    if (res.success) {
      closing.succeed();
      toast.success(`Granted ${slug} to ${email}`);
    } else {
      toast.error(res.error);
    }
    return res;
  }

  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-start"
    >
      <label htmlFor="grant-email" className="sr-only">
        Vendor email
      </label>
      <Input
        id="grant-email"
        name="email"
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="vendor@business.sg"
        className="min-h-11 sm:max-w-xs"
      />
      <Select value={slug} onValueChange={setSlug}>
        <SelectTrigger
          aria-label="Kit"
          className="min-h-11 w-full sm:w-auto sm:min-w-40"
        >
          <SelectValue placeholder="Select a kit" />
        </SelectTrigger>
        <SelectContent>
          {products.map((p) => (
            <SelectItem key={p.slug} value={p.slug}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <AdminActionDialog
        capability={admin.capabilities["merqo.kit-access.grant"]}
        triggerLabel="Grant access"
        triggerVariant="default"
        className="min-h-11"
        disabled={!ready}
        title={`Grant ${kit} access to ${email}?`}
        description={closing.wrap(
          `Merqo records ${kit} as active for this email, replacing any waitlist or setup entry. It creates no account inside ${kit} and changes no subscription. This is recorded in the activity log.`,
        )}
        confirmLabel="Grant access"
        pendingLabel="Granting…"
        onAction={grant}
      />
      {!slug && (
        <p className="self-center text-xs text-muted-foreground">
          Pick a kit to grant access.
        </p>
      )}
    </form>
  );
}
