import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => m);

import {
  claimGrant,
  findMintedEventPass,
  insertOrder,
  listOpenOrders,
  listOwnOrders,
  reclaimStaleGrant,
  releaseGrant,
} from "./store";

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
    "or",
    "lte",
    "gte",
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
          granted_by: null,
          granted_by_admin_id: null,
          problem: null,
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

const CRON = { by: "cron" } as const;

describe("claimGrant", () => {
  it("only succeeds while granted_at is still null and records the actor", async () => {
    const { client, calls } = builder({ data: [{ id: "o1" }], error: null });
    m.createServiceClient.mockResolvedValue(client);
    const actor = { by: "admin", adminId: "a1" } as const;
    expect(await claimGrant("o1", "2026-11-29T00:00:00Z", actor)).toBe(true);
    expect(calls).toContainEqual(["is", ["granted_at", null]]);
    expect(calls).toContainEqual([
      "in",
      ["status", ["pending", "paid_claimed", "confirmed", "expired"]],
    ]);
    expect(calls).toContainEqual([
      "update",
      [
        expect.objectContaining({
          granted_by: "admin",
          granted_by_admin_id: "a1",
        }),
      ],
    ]);
  });

  it("is false when no row matched", async () => {
    const { client } = builder({ data: [], error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(await claimGrant("o1", "2026-11-29T00:00:00Z", CRON)).toBe(false);
  });
});

describe("reclaimStaleGrant", () => {
  it("only takes a confirmed claim with no grant reference that is stale", async () => {
    const { client, calls } = builder({ data: [{ id: "o1" }], error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(await reclaimStaleGrant("o1", "2026-11-29T00:00:00Z", CRON)).toBe(
      true,
    );
    expect(calls).toContainEqual(["eq", ["status", "confirmed"]]);
    expect(calls).toContainEqual(["is", ["grant_ref", null]]);
    expect(calls).toContainEqual([
      "lte",
      ["granted_at", "2026-11-29T00:00:00Z"],
    ]);
  });

  it("is false when the claim is fresh or already recorded", async () => {
    const { client } = builder({ data: [], error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(await reclaimStaleGrant("o1", "2026-11-29T00:00:00Z", CRON)).toBe(
      false,
    );
  });
});

describe("releaseGrant", () => {
  it("clears the claim and its actor", async () => {
    const { client, calls } = builder({ data: null, error: null });
    m.createServiceClient.mockResolvedValue(client);
    await releaseGrant("o1");
    expect(calls).toContainEqual([
      "update",
      [{ granted_at: null, granted_by: null, granted_by_admin_id: null }],
    ]);
  });
});

describe("listOpenOrders", () => {
  it("keeps recently expired orders so a late payment is still seen", async () => {
    const { client, calls } = builder({ data: [], error: null });
    m.createServiceClient.mockResolvedValue(client);
    await listOpenOrders();
    const or = calls.find(([name]) => name === "or");
    expect(String(or?.[1][0])).toContain("status.eq.expired");
    expect(String(or?.[1][0])).toContain("pending,paid_claimed,confirmed");
  });
});

describe("findMintedEventPass", () => {
  const order = {
    vendorId: "v1",
    amountCents: 900,
    confirmedAt: "2026-11-29T00:00:00Z",
  } as never;

  it("is null without a confirmation time", async () => {
    expect(
      await findMintedEventPass({
        ...(order as object),
        confirmedAt: null,
      } as never),
    ).toBeNull();
  });

  it("returns a pass minted since confirmation that no order owns", async () => {
    const passes = builder({ data: [{ id: "p1" }, { id: "p2" }], error: null });
    const used = builder({ data: [{ grant_ref: "p1" }], error: null });
    m.createServiceClient.mockResolvedValue({
      from: (table: string) =>
        table === "event_passes" ? passes.client.from() : used.client.from(),
    });
    expect(await findMintedEventPass(order)).toBe("p2");
    expect(passes.calls).toContainEqual(["eq", ["created_by", "v1"]]);
    expect(passes.calls).toContainEqual(["eq", ["prepaid_cents", 900]]);
    expect(passes.calls).toContainEqual([
      "gte",
      ["created_at", "2026-11-29T00:00:00Z"],
    ]);
  });

  it("is null when every candidate belongs to another order", async () => {
    const passes = builder({ data: [{ id: "p1" }], error: null });
    const used = builder({ data: [{ grant_ref: "p1" }], error: null });
    m.createServiceClient.mockResolvedValue({
      from: (table: string) =>
        table === "event_passes" ? passes.client.from() : used.client.from(),
    });
    expect(await findMintedEventPass(order)).toBeNull();
  });
});
