// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  claimRenewalReminder,
  loadRenewalsDue,
  releaseRenewalReminder,
} from "@/lib/entitlements/renewal-reminder-store";

const DAY_MS = 86_400_000;
const LOCAL_HOSTS = ["127.0.0.1", "localhost"];

/** A period end with microseconds, which a JavaScript Date would drop. */
const periodEnd = (days: number) =>
  new Date(Date.now() + days * DAY_MS)
    .toISOString()
    .replace(/\.\d{3}Z$/, ".123456+00:00");

/** How PostgREST treats a filtered update cannot be shown by a mocked client,
 *  so these run the claim against a local Supabase stack. */
describe.skipIf(process.env.MERQO_E2E_AUTH !== "1")(
  "renewal reminder claim over PostgREST",
  () => {
    const connect = () => {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
      // This creates and deletes users and subscriptions.
      if (!LOCAL_HOSTS.includes(new URL(url).hostname)) {
        throw new Error("refusing to write to a database that is not local");
      }
      return createClient(url, process.env.SUPABASE_SECRET_KEY!, {
        db: { schema: "merqo" },
        auth: { persistSession: false },
      });
    };
    let admin: ReturnType<typeof connect>;
    let vendorId = "";
    let id = "";

    beforeAll(async () => {
      admin = connect();
      const user = await admin.auth.admin.createUser({
        email: `renewal-${randomUUID()}@merqo.test`,
        email_confirm: true,
      });
      if (user.error) throw user.error;
      vendorId = user.data.user.id;
      const start = new Date(Date.now() - 25 * DAY_MS).toISOString();
      const { data, error } = await admin
        .from("subscriptions")
        .insert({
          vendor_id: vendorId,
          plan_slug: "qkit",
          interval: "month",
          current_period_start: start,
          current_period_end: periodEnd(5),
          renewal_anchor: start,
          locked_price_cents: 100,
          included_kits: ["qkit"],
        })
        .select("id")
        .single();
      if (error) throw error;
      id = data.id as string;
    });

    afterAll(async () => {
      if (vendorId) await admin.auth.admin.deleteUser(vendorId);
    });

    /** The period end exactly as the app receives it, or undefined when the
     *  subscription is not due. */
    async function dueEnd() {
      const now = Date.now();
      const due = await loadRenewalsDue(
        new Date(now),
        new Date(now + 8 * DAY_MS),
      );
      return due?.find((d) => d.subscriptionId === id)?.periodEnd;
    }

    it("claims a period once, releases it, and claims the next one", async () => {
      const first = await dueEnd();
      expect(first).toContain(".123456");
      expect(await claimRenewalReminder(id, first!)).toBe(true);
      expect(await claimRenewalReminder(id, first!)).toBe(false);
      expect(await dueEnd()).toBeUndefined();

      await releaseRenewalReminder(id, first!);
      expect(await dueEnd()).toBe(first);
      expect(await claimRenewalReminder(id, first!)).toBe(true);

      const { error } = await admin
        .from("subscriptions")
        .update({ current_period_end: periodEnd(6) })
        .eq("id", id);
      if (error) throw error;
      expect(await claimRenewalReminder(id, first!)).toBe(false);
      const next = await dueEnd();
      expect(next).not.toBe(first);
      expect(await claimRenewalReminder(id, next!)).toBe(true);
      expect(await claimRenewalReminder(id, next!)).toBe(false);
    });
  },
);
