// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { flagCancelledOrder, markGranted } from "@/lib/plan-orders/store";
import {
  clearStuckProblem,
  raiseStuckProblem,
} from "@/lib/plan-orders/stuck-store";

/** How PostgREST treats a filtered update cannot be shown by a mocked client,
 *  so these run the writes against a local Supabase stack. */
describe.skipIf(process.env.MERQO_E2E_AUTH !== "1")(
  "plan order writes over PostgREST",
  () => {
    const connect = () =>
      createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SECRET_KEY!,
        { db: { schema: "merqo" }, auth: { persistSession: false } },
      );
    let admin: ReturnType<typeof connect>;
    let vendorId = "";
    let planSlug = "";

    beforeAll(async () => {
      admin = connect();
      const user = await admin.auth.admin.createUser({
        email: `plan-orders-${randomUUID()}@merqo.test`,
        email_confirm: true,
      });
      if (user.error) throw user.error;
      vendorId = user.data.user.id;
      const plan = await admin.from("plans").select("slug").limit(1).single();
      if (plan.error) throw plan.error;
      planSlug = plan.data.slug;
    });

    afterAll(async () => {
      if (vendorId) await admin.auth.admin.deleteUser(vendorId);
    });

    async function insert(status: string, problem: string | null) {
      const { data, error } = await admin
        .from("plan_orders")
        .insert({
          vendor_id: vendorId,
          plan_slug: planSlug,
          amount_cents: 100,
          status,
          problem,
        })
        .select("id")
        .single();
      if (error) throw error;
      return data.id as string;
    }

    async function read(id: string) {
      const { data, error } = await admin
        .from("plan_orders")
        .select("status, problem")
        .eq("id", id)
        .single();
      if (error) throw error;
      return data;
    }

    it.each([null, "a note"])(
      "raises a stuck problem once over %s",
      async (before) => {
        const id = await insert("confirmed", before);
        expect(await raiseStuckProblem(id, "not granted: one")).toBe(true);
        expect(await raiseStuckProblem(id, "not granted: two")).toBe(false);
        expect((await read(id)).problem).toBe("not granted: two");
        await clearStuckProblem(id);
        expect((await read(id)).problem).toBeNull();
      },
    );

    it.each([null, "a note"])(
      "flags a cancelled order once over %s",
      async (before) => {
        const id = await insert("cancelled", before);
        const flag = "paid after it was cancelled, refund or grant by hand";
        expect(await flagCancelledOrder(id, flag)).toBe(true);
        expect(await flagCancelledOrder(id, flag)).toBe(false);
        expect((await read(id)).problem).toBe(flag);
      },
    );

    it("records a grant only on a confirmed order", async () => {
      const closed = await insert("cancelled", null);
      expect(await markGranted(closed, randomUUID())).toBe(false);
      expect((await read(closed)).status).toBe("cancelled");
      const open = await insert("confirmed", null);
      expect(await markGranted(open, randomUUID())).toBe(true);
    });
  },
);
