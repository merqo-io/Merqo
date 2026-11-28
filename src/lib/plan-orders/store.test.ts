import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => m);

import {
  claimGrant,
  eventPassExists,
  insertOrder,
  listOpenOrders,
  listOwnOrders,
  reclaimStaleGrant,
  releaseGrant,
  reserveGrantRef,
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
    "maybeSingle",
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
    expect(await claimGrant("o1", "2026-11-29T00:00:00Z", actor)).toEqual(
      expect.stringMatching(/^2\d{3}-/),
    );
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
    expect(await claimGrant("o1", "2026-11-29T00:00:00Z", CRON)).toBeNull();
  });
});

describe("reclaimStaleGrant", () => {
  it("only takes a confirmed claim that is stale, whatever its grant reference", async () => {
    const { client, calls } = builder({ data: [{ id: "o1" }], error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(await reclaimStaleGrant("o1", "2026-11-29T00:00:00Z", CRON)).toEqual(
      expect.stringMatching(/^2\d{3}-/),
    );
    expect(calls).toContainEqual(["eq", ["status", "confirmed"]]);
    expect(calls).not.toContainEqual(["is", ["grant_ref", null]]);
    expect(calls).toContainEqual([
      "lte",
      ["granted_at", "2026-11-29T00:00:00Z"],
    ]);
  });

  it("is false when the claim is fresh or already recorded", async () => {
    const { client } = builder({ data: [], error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(
      await reclaimStaleGrant("o1", "2026-11-29T00:00:00Z", CRON),
    ).toBeNull();
  });
});

describe("releaseGrant", () => {
  it("clears only the claim with this run's timestamp", async () => {
    const { client, calls } = builder({ data: null, error: null });
    m.createServiceClient.mockResolvedValue(client);
    await releaseGrant("o1", "2026-11-29T00:00:00.000Z");
    expect(calls).toContainEqual([
      "eq",
      ["granted_at", "2026-11-29T00:00:00.000Z"],
    ]);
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

describe("reserveGrantRef", () => {
  it("writes the reference only while it is empty and returns the stored one", async () => {
    const { client, calls } = builder({
      data: { grant_ref: "first" },
      error: null,
    });
    m.createServiceClient.mockResolvedValue(client);
    expect(await reserveGrantRef("o1", "second")).toBe("first");
    expect(calls).toContainEqual(["update", [{ grant_ref: "second" }]]);
    expect(calls).toContainEqual(["is", ["grant_ref", null]]);
  });
});

describe("eventPassExists", () => {
  it("is true when the pass row is there", async () => {
    const { client, calls } = builder({ data: { id: "p1" }, error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(await eventPassExists("p1")).toBe(true);
    expect(calls).toContainEqual(["eq", ["id", "p1"]]);
  });

  it("is false when the row is missing", async () => {
    const { client } = builder({ data: null, error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(await eventPassExists("p1")).toBe(false);
  });
});
