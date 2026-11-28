import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => m);

import { claimGrant, insertOrder, listOwnOrders } from "./store";

/** A thenable query builder that records every call made on it. */
function builder(result: { data: unknown; error: unknown }) {
  const calls: [string, unknown[]][] = [];
  const q: Record<string, unknown> = {
    then: (resolve: (v: unknown) => unknown) => resolve(result),
  };
  for (const name of [
    "select",
    "insert",
    "update",
    "eq",
    "in",
    "is",
    "order",
    "limit",
    "single",
  ]) {
    q[name] = (...args: unknown[]) => {
      calls.push([name, args]);
      return q;
    };
  }
  return { client: { from: () => q }, calls };
}

beforeEach(() => vi.clearAllMocks());

describe("listOwnOrders", () => {
  it("reads through the session client so RLS scopes the rows", async () => {
    const { client } = builder({
      data: [
        {
          id: "o1",
          vendor_id: "v1",
          plan_slug: "tier-a",
          amount_cents: 1500,
          status: "pending",
          paykit_transaction_id: null,
          pay_url: null,
          grant_ref: null,
          created_at: "2026-11-29T00:00:00Z",
          confirmed_at: null,
          granted_at: null,
        },
      ],
      error: null,
    });
    m.createServerClient.mockReturnValue(client);
    const rows = await listOwnOrders();
    expect(rows).toHaveLength(1);
    expect(rows[0].planSlug).toBe("tier-a");
    expect(m.createServiceClient).not.toHaveBeenCalled();
  });
});

describe("insertOrder", () => {
  it("returns null on the one-pending-order unique violation", async () => {
    const { client } = builder({
      data: null,
      error: { code: "23505", message: "dup" },
    });
    m.createServiceClient.mockResolvedValue(client);
    expect(
      await insertOrder({ vendorId: "v1", planSlug: "tier-a", amountCents: 1 }),
    ).toBeNull();
  });
});

describe("claimGrant", () => {
  it("only succeeds while granted_at is still null", async () => {
    const { client, calls } = builder({ data: [{ id: "o1" }], error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(await claimGrant("o1", "2026-11-29T00:00:00Z")).toBe(true);
    expect(calls).toContainEqual(["is", ["granted_at", null]]);
    expect(calls).toContainEqual([
      "in",
      ["status", ["pending", "paid_claimed", "confirmed"]],
    ]);
  });

  it("is false when no row matched", async () => {
    const { client } = builder({ data: [], error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(await claimGrant("o1", "2026-11-29T00:00:00Z")).toBe(false);
  });
});
