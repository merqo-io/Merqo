// @vitest-environment node
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { markGranted, setProblem } from "@/lib/plan-orders/store";
import {
  clearGrantedMarker,
  clearStuckProblem,
  flagCancelledOrder,
  markAlertUnsent,
  markClosing,
  raiseStuckProblem,
  removeClosingMarker,
} from "@/lib/plan-orders/stuck-store";
import { closingMarker, PAID_AFTER_CANCEL } from "@/lib/plan-orders/problems";
import { isLocalSupabaseUrl } from "./local-only";

/** How PostgREST treats a filtered update cannot be shown by a mocked client,
 *  so these run the writes against a local Supabase stack. They create and
 *  delete users, so they refuse any other host. */
describe.skipIf(
  process.env.MERQO_E2E_AUTH !== "1" ||
    !isLocalSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
)("plan order writes over PostgREST", () => {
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

  it("raises a stuck alert again only while it is marked unsent", async () => {
    const id = await insert("confirmed", null);
    expect(await raiseStuckProblem(id, "not granted: one")).toBe(true);
    await markAlertUnsent(id, "not granted: one");
    expect((await read(id)).problem).toBe("not granted: one (alert not sent)");
    expect(await raiseStuckProblem(id, "not granted: one")).toBe(true);
    expect(await raiseStuckProblem(id, "not granted: one")).toBe(false);
  });

  it("flags a cancelled order again while its alert is unsent", async () => {
    const id = await insert("cancelled", PAID_AFTER_CANCEL);
    await markAlertUnsent(id, PAID_AFTER_CANCEL);
    expect(await flagCancelledOrder(id, PAID_AFTER_CANCEL)).toBe(true);
    expect(await flagCancelledOrder(id, PAID_AFTER_CANCEL)).toBe(false);
  });

  it.each([null, "not granted: (PayKit), a.b"])(
    "keeps the closing marker put over %s until it is removed",
    async (before) => {
      const id = await insert("paid_claimed", before);
      const marker = closingMarker(before);
      expect(await markClosing(id, "something else", marker)).toBe(false);
      expect(await markClosing(id, before, marker)).toBe(true);
      expect(await raiseStuckProblem(id, "not granted: two")).toBe(false);
      await setProblem(id, "a note");
      await setProblem(id, null);
      await clearStuckProblem(id);
      expect((await read(id)).problem).toBe(marker);
      await removeClosingMarker(id, marker, before);
      expect((await read(id)).problem).toBe(before);
    },
  );

  it("swaps and closes over a marker on an expired order", async () => {
    const id = await insert("expired", "not granted: PayKit a");
    const first = closingMarker("not granted: PayKit a");
    const second = closingMarker("not granted: PayKit a");
    expect(await markClosing(id, "not granted: PayKit a", first)).toBe(true);
    expect(await markClosing(id, first, second)).toBe(true);
    await removeClosingMarker(id, first, null);
    expect((await read(id)).problem).toBe(second);
  });

  it("takes a marker off a granted order only", async () => {
    const marker = closingMarker("a note");
    const open = await insert("confirmed", marker);
    await clearGrantedMarker(open);
    expect((await read(open)).problem).toBe(marker);
    const granted = await insert("granted", marker);
    await clearGrantedMarker(granted);
    expect((await read(granted)).problem).toBe("a note");
  });

  it("writes and clears a note", async () => {
    const id = await insert("confirmed", null);
    await setProblem(id, "one");
    await setProblem(id, "two");
    expect((await read(id)).problem).toBe("two");
    await setProblem(id, null);
    expect((await read(id)).problem).toBeNull();
  });

  it("records a grant only on a confirmed order", async () => {
    const closed = await insert("cancelled", null);
    expect(await markGranted(closed, randomUUID())).toBe(false);
    expect((await read(closed)).status).toBe("cancelled");
    const open = await insert("confirmed", null);
    expect(await markGranted(open, randomUUID())).toBe(true);
  });
});
