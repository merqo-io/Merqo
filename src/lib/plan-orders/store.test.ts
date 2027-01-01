import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  createServiceClient: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => m);

import {
  claimGrant,
  eventPassExists,
  findPendingOrder,
  listActivePasses,
  unfinishedGrant,
  replacePeriodStart,
  listCancelledCheckouts,
  listVendorCancelledCheckouts,
  countOrdersSince,
  periodStartSupported,
  readPeriodStart,
  reservePeriodStart,
  getOrder,
  insertOrder,
  listOpenOrders,
  listOwnOrders,
  listRecentOrders,
  markGranted,
  reclaimStaleGrant,
  releaseGrant,
  reserveGrantRef,
  setCheckout,
  setProblem,
  transition,
  vendorEmail,
} from "./store";
import { listClaimedOrders, returnToPending } from "./claim-store";
import {
  clearGrantedMarker,
  clearStuckProblem,
  closeAsRefundedOrder,
  flagCancelledOrder,
  markAlertUnsent,
  markClosing,
  raiseStuckProblem,
  removeClosingMarker,
} from "./stuck-store";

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
    "gt",
    "like",
    "not",
    "neq",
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

/** One result per update, in order. */
function updates(...rows: unknown[][]) {
  const made = rows.map((data) => builder({ data, error: null }));
  let next = 0;
  m.createServiceClient.mockResolvedValue({
    from: () => made[next++].client.from(),
  });
  return () => made.flatMap((q) => q.calls);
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
      await insertOrder({
        vendorId: "v1",
        planSlug: "tier-a",
        amountCents: 1,
        interval: "month",
        founder: false,
      }),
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

const ROW = {
  id: "o1",
  vendor_id: "v1",
  plan_slug: "tier-a",
  amount_cents: 1500,
  status: "pending",
};

describe("store reads and writes", () => {
  const failure = { data: null, error: { message: "boom" } };

  const cases: [string, () => Promise<unknown>, string][] = [
    ["listOwnOrders", () => listOwnOrders(), "plan orders read: boom"],
    ["listRecentOrders", () => listRecentOrders(5), "plan orders read: boom"],
    ["listOpenOrders", () => listOpenOrders("v1"), "plan orders read: boom"],
    ["getOrder", () => getOrder("o1"), "plan order read: boom"],
    [
      "findPendingOrder",
      () => findPendingOrder("v1", "tier-a", "month"),
      "plan order read: boom",
    ],
    [
      "insertOrder",
      () =>
        insertOrder({
          vendorId: "v1",
          planSlug: "p",
          amountCents: 1,
          interval: "month",
          founder: false,
        }),
      "plan order insert: boom",
    ],
    [
      "setCheckout",
      () => setCheckout("o1", "tx", null),
      "plan order update: boom",
    ],
    [
      "transition",
      () => transition("o1", ["pending"], { status: "expired" }),
      "plan order update: boom",
    ],
    [
      "claimGrant",
      () => claimGrant("o1", "t", { by: "cron" }),
      "plan order claim: boom",
    ],
    [
      "reclaimStaleGrant",
      () => reclaimStaleGrant("o1", "t", { by: "cron" }),
      "plan order reclaim: boom",
    ],
    ["releaseGrant", () => releaseGrant("o1", "t"), "plan order release: boom"],
    [
      "markGranted",
      () => markGranted("o1", "ref"),
      "plan order grant mark: boom",
    ],
    ["setProblem", () => setProblem("o1", "x"), "plan order problem: boom"],
    [
      "reserveGrantRef",
      () => reserveGrantRef("o1", "ref"),
      "plan order reserve: boom",
    ],
    ["eventPassExists", () => eventPassExists("p1"), "event pass read: boom"],
    ["listClaimedOrders", () => listClaimedOrders(), "plan orders read: boom"],
    ["returnToPending", () => returnToPending("o1"), "plan order update: boom"],
  ];

  it.each(cases)("%s throws on a database error", async (_n, call, message) => {
    const { client } = builder(failure);
    m.createServiceClient.mockResolvedValue(client);
    m.createServerClient.mockResolvedValue(client);
    await expect(call()).rejects.toThrow(message);
  });

  it("maps rows from the recent, single and pending reads", async () => {
    const { client } = builder({ data: [ROW], error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(await listRecentOrders(5)).toHaveLength(1);
    expect(await listOpenOrders()).toHaveLength(1);
    const one = builder({ data: ROW, error: null });
    m.createServiceClient.mockResolvedValue(one.client);
    expect((await getOrder("o1"))?.planSlug).toBe("tier-a");
    expect((await findPendingOrder("v1", "tier-a", "month"))?.id).toBe("o1");
    expect(
      (
        await insertOrder({
          vendorId: "v1",
          planSlug: "p",
          amountCents: 1,
          interval: "month",
          founder: false,
        })
      )?.id,
    ).toBe("o1");
  });

  it("returns null when a single read finds nothing", async () => {
    const { client } = builder({ data: null, error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(await getOrder("o1")).toBeNull();
    expect(await findPendingOrder("v1", "tier-a", "month")).toBeNull();
  });

  it("writes checkout, problem and grant marks, and reports transitions", async () => {
    const ok = builder({ data: [{ id: "o1" }], error: null });
    m.createServiceClient.mockResolvedValue(ok.client);
    await setCheckout("o1", "tx", "https://pay");
    await setProblem("o1", null);
    await markGranted("o1", "ref");
    expect(
      await transition("o1", ["pending"], {
        status: "confirmed",
        confirmedAt: "t",
      }),
    ).toBe(true);
    const none = builder({ data: null, error: null });
    m.createServiceClient.mockResolvedValue(none.client);
    expect(await transition("o1", ["pending"], { status: "expired" })).toBe(
      false,
    );
  });

  it("fails reserveGrantRef when the follow-up read errors or is empty", async () => {
    const sequence = (second: { data: unknown; error: unknown }) => {
      const queries = [
        builder({ data: null, error: null }).client.from(),
        builder(second).client.from(),
      ];
      let i = 0;
      return { from: () => queries[i++] };
    };
    m.createServiceClient.mockResolvedValueOnce(
      sequence({ data: null, error: { message: "boom" } }),
    );
    await expect(reserveGrantRef("o1", "ref")).rejects.toThrow(
      "plan order read: boom",
    );
    m.createServiceClient.mockResolvedValueOnce(
      sequence({ data: { grant_ref: null }, error: null }),
    );
    await expect(reserveGrantRef("o1", "ref")).rejects.toThrow(
      "no grant reference",
    );
  });

  it("looks up a vendor email through the auth admin api", async () => {
    const admin = (result: unknown) => ({
      auth: { admin: { getUserById: async () => result } },
    });
    m.createServiceClient.mockResolvedValue(
      admin({ data: { user: { email: "v@test.sg" } }, error: null }),
    );
    expect(await vendorEmail("v1")).toBe("v@test.sg");
    m.createServiceClient.mockResolvedValue(
      admin({ data: { user: null }, error: null }),
    );
    expect(await vendorEmail("v1")).toBeNull();
    m.createServiceClient.mockResolvedValue(
      admin({ data: { user: null }, error: { message: "boom" } }),
    );
    await expect(vendorEmail("v1")).rejects.toThrow("vendor email: boom");
  });
});

describe("listActivePasses", () => {
  it("skips the read when there are no grant refs", async () => {
    expect(await listActivePasses("v1", [])).toEqual([]);
    expect(m.createServiceClient).not.toHaveBeenCalled();
  });

  it("scopes the read to the vendor and maps passes", async () => {
    const pass = builder({
      data: [{ id: "p1", ends_at: "2026-12-05T00:00:00Z" }],
      error: null,
    });
    m.createServiceClient.mockResolvedValue(pass.client);
    expect(await listActivePasses("v1", ["p1"])).toEqual([
      { grantRef: "p1", endsAt: "2026-12-05T00:00:00Z" },
    ]);
    expect(pass.calls).toContainEqual(["eq", ["vendor_id", "v1"]]);
    expect(pass.calls).toContainEqual(["in", ["id", ["p1"]]]);
  });

  it("throws when a read fails", async () => {
    const bad = builder({ data: null, error: { message: "boom" } });
    m.createServiceClient.mockResolvedValue(bad.client);
    await expect(listActivePasses("v1", ["p1"])).rejects.toThrow("boom");
  });
});

describe("period start", () => {
  const use = (result: { data: unknown; error: unknown }) => {
    const q = builder(result);
    m.createServiceClient.mockResolvedValue(q.client);
    return q;
  };
  const broken = { data: null, error: { code: "08006", message: "boom" } };

  it.each(["42703", "PGRST204"])(
    "reports the column missing on %s",
    async (code) => {
      use({ data: null, error: { code, message: "no column" } });
      expect(await periodStartSupported()).toBe(false);
      expect(await readPeriodStart("o1")).toBeUndefined();
    },
  );

  it("throws on any other error", async () => {
    use(broken);
    await expect(periodStartSupported()).rejects.toThrow("boom");
    await expect(readPeriodStart("o1")).rejects.toThrow("boom");
    await expect(reservePeriodStart("o1", "x")).rejects.toThrow("boom");
    await expect(unfinishedGrant("v1", "qkit", "o1")).rejects.toThrow("boom");
    await expect(replacePeriodStart("o1", "c", "x")).rejects.toThrow("boom");
    await expect(listCancelledCheckouts("v1")).rejects.toThrow("boom");
    await expect(flagCancelledOrder("o1", "p")).rejects.toThrow("boom");
  });

  it("reports the column present", async () => {
    use({ data: [], error: null });
    expect(await periodStartSupported()).toBe(true);
  });

  it("writes only over an empty start and returns the stored one", async () => {
    const q = use({ data: { period_start: "first" }, error: null });
    expect(await reservePeriodStart("o1", "second")).toBe("first");
    expect(q.calls).toContainEqual(["is", ["period_start", null]]);
  });

  it("throws when no start was stored", async () => {
    use({ data: { period_start: null }, error: null });
    await expect(reservePeriodStart("o1", "x")).rejects.toThrow(
      "no period start",
    );
  });

  it("names another confirmed order with a fixed start", async () => {
    const q = use({ data: [{ id: "o2" }], error: null });
    expect(await unfinishedGrant("v1", "qkit", "o1")).toBe("o2");
    expect(q.calls).toContainEqual(["neq", ["id", "o1"]]);
    expect(q.calls).toContainEqual(["eq", ["status", "confirmed"]]);
    use({ data: [], error: null });
    expect(await unfinishedGrant("v1", "qkit", "o1")).toBeNull();
  });

  it("returns null when a unique index refuses the start", async () => {
    use({ data: null, error: { code: "23505", message: "duplicate" } });
    expect(await reservePeriodStart("o1", "x")).toBeNull();
  });

  it("moves a start only for the claim holder", async () => {
    const q = use({ data: [{ id: "o1" }], error: null });
    await replacePeriodStart("o1", "claim", "later");
    expect(q.calls).toContainEqual(["eq", ["granted_at", "claim"]]);
    use({ data: [], error: null });
    await expect(replacePeriodStart("o1", "claim", "x")).rejects.toThrow(
      "claim no longer held",
    );
  });
});

describe("cancelled checkouts", () => {
  const UNCHECKED =
    'problem.is.null,problem.not.in.("paid after it was cancelled, refund or grant by hand","closed as refunded")';

  it("reads a vendor's newest five that are not yet settled", async () => {
    const q = builder({ data: [], error: null });
    m.createServiceClient.mockResolvedValue(q.client);
    expect(await listVendorCancelledCheckouts("v1")).toEqual([]);
    expect(q.calls).toContainEqual(["eq", ["status", "cancelled"]]);
    expect(q.calls).toContainEqual([
      "not",
      ["paykit_transaction_id", "is", null],
    ]);
    expect(q.calls).toContainEqual(["or", [UNCHECKED]]);
    expect(q.calls).toContainEqual([
      "order",
      ["created_at", { ascending: false }],
    ]);
    expect(q.calls).toContainEqual(["limit", [5]]);
    expect(q.calls).toContainEqual(["eq", ["vendor_id", "v1"]]);
  });

  it("pages every vendor's by id, back 37 days", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-24T00:00:00Z") });
    const q = builder({ data: [], error: null });
    m.createServiceClient.mockResolvedValue(q.client);
    await listCancelledCheckouts("o9");
    vi.useRealTimers();
    expect(q.calls).toContainEqual([
      "gte",
      ["created_at", "2026-11-17T00:00:00.000Z"],
    ]);
    expect(q.calls).toContainEqual(["or", [UNCHECKED]]);
    expect(q.calls).toContainEqual(["order", ["id", { ascending: true }]]);
    expect(q.calls).toContainEqual(["gt", ["id", "o9"]]);
  });

  it("flags an order with no problem", async () => {
    const calls = updates([{ id: "o1" }]);
    expect(await flagCancelledOrder("o1", "late, payment")).toBe(true);
    expect(calls()).toContainEqual(["is", ["problem", null]]);
    expect(calls().some(([name]) => name === "or")).toBe(false);
  });

  it("flags an order holding another problem", async () => {
    const calls = updates([], [{ id: "o1" }]);
    expect(await flagCancelledOrder("o1", "late, payment")).toBe(true);
    expect(calls()).toContainEqual(["neq", ["problem", "late, payment"]]);
    expect(calls().some(([name]) => name === "or")).toBe(false);
  });

  it("reports an order already flagged", async () => {
    updates([], []);
    expect(await flagCancelledOrder("o1", "late")).toBe(false);
  });
});

describe("stuck orders", () => {
  const problem = "not granted: waiting";

  it("raises the problem on an open order with none", async () => {
    const calls = updates([{ id: "o1" }]);
    expect(await raiseStuckProblem("o1", problem)).toBe(true);
    expect(calls()).toContainEqual(["update", [{ problem }]]);
    expect(calls()).toContainEqual([
      "not",
      ["status", "in", "(granted,cancelled)"],
    ]);
    expect(calls()).toContainEqual(["is", ["problem", null]]);
    expect(calls().some(([name]) => name === "or")).toBe(false);
  });

  it("raises it over a note", async () => {
    const calls = updates([], [{ id: "o1" }]);
    expect(await raiseStuckProblem("o1", problem)).toBe(true);
    expect(calls()).toContainEqual([
      "not",
      ["problem", "like", "not granted: %"],
    ]);
    expect(calls().some(([name]) => name === "or")).toBe(false);
  });

  it("takes over an alert that did not send", async () => {
    const calls = updates([], [], [{ id: "o1" }]);
    expect(await raiseStuckProblem("o1", problem)).toBe(true);
    expect(calls()).toContainEqual([
      "like",
      ["problem", "not granted: % (alert not sent)"],
    ]);
  });

  it("never raises over the closing marker", async () => {
    const calls = updates([], [{ id: "o1" }]);
    await raiseStuckProblem("o1", problem);
    expect(calls()).toContainEqual([
      "not",
      ["problem", "like", "closing as refunded%"],
    ]);
  });

  it("only rewrites the reason of one already stuck", async () => {
    const calls = updates([], [], [], []);
    expect(await raiseStuckProblem("o1", problem)).toBe(false);
    expect(calls()).toContainEqual(["like", ["problem", "not granted: %"]]);
    expect(calls().some(([name]) => name === "or")).toBe(false);
  });

  it("throws when the write fails", async () => {
    m.createServiceClient.mockResolvedValue(
      builder({ data: null, error: { message: "boom" } }).client,
    );
    await expect(raiseStuckProblem("o1", problem)).rejects.toThrow("boom");
    await expect(clearStuckProblem("o1")).rejects.toThrow("boom");
    await expect(closeAsRefundedOrder("o1", "t", true)).rejects.toThrow("boom");
    await expect(countOrdersSince("v1", "t")).rejects.toThrow("boom");
  });

  it("clears only a not-granted problem", async () => {
    const q = builder({ data: null, error: null });
    m.createServiceClient.mockResolvedValue(q.client);
    await clearStuckProblem("o1");
    expect(q.calls).toContainEqual(["like", ["problem", "not granted: %"]]);
  });

  it("does not overwrite the problem of a cancelled order", async () => {
    const q = builder({ data: null, error: null });
    m.createServiceClient.mockResolvedValue(q.client);
    await setProblem("o1", null);
    expect(q.calls).toContainEqual(["neq", ["status", "cancelled"]]);
  });

  it.each([
    [true, { period_start: null }],
    [false, {}],
  ])(
    "closes under the claim, freeing the period start (column: %s)",
    async (hasColumn, extra) => {
      const q = builder({ data: [{ id: "o1" }], error: null });
      m.createServiceClient.mockResolvedValue(q.client);
      expect(await closeAsRefundedOrder("o1", "claim", hasColumn)).toBe(true);
      expect(q.calls).toContainEqual([
        "update",
        [
          {
            status: "cancelled",
            problem: "closed as refunded",
            granted_at: null,
            granted_by: null,
            granted_by_admin_id: null,
            ...extra,
          },
        ],
      ]);
      expect(q.calls).toContainEqual(["eq", ["status", "confirmed"]]);
      expect(q.calls).toContainEqual(["eq", ["granted_at", "claim"]]);
    },
  );

  it.each([
    ["not granted: a", ["like", ["problem", "not granted: %"]]],
    ["paid late", ["eq", ["problem", "paid late"]]],
  ])("marks an unsent alert on %s", async (problem, filter) => {
    const q = builder({ data: null, error: null });
    m.createServiceClient.mockResolvedValue(q.client);
    await markAlertUnsent("o1", problem);
    expect(q.calls).toContainEqual([
      "update",
      [{ problem: `${problem} (alert not sent)` }],
    ]);
    expect(q.calls).toContainEqual(filter);
  });

  it.each([
    [null, ["is", ["problem", null]]],
    ["a note", ["eq", ["problem", "a note"]]],
  ])(
    "marks an open order closing only over the problem read (%s)",
    async (previous, filter) => {
      const q = builder({ data: [{ id: "o1" }], error: null });
      m.createServiceClient.mockResolvedValue(q.client);
      expect(await markClosing("o1", previous, "marker")).toBe(true);
      expect(q.calls).toContainEqual(filter);
      expect(q.calls).toContainEqual([
        "in",
        ["status", ["pending", "paid_claimed", "confirmed", "expired"]],
      ]);
    },
  );

  it("takes a marker off a granted order, restoring what it replaced", async () => {
    const marker = "closing as refunded [0a1b2c3d], was: a note";
    const q = builder({ data: { problem: marker }, error: null });
    m.createServiceClient.mockResolvedValue(q.client);
    await clearGrantedMarker("o1");
    expect(q.calls).toContainEqual(["update", [{ problem: "a note" }]]);
    expect(q.calls).toContainEqual(["eq", ["status", "granted"]]);
    expect(q.calls).toContainEqual(["eq", ["problem", marker]]);
  });

  it("writes nothing on a granted order with no marker", async () => {
    const q = builder({ data: null, error: null });
    m.createServiceClient.mockResolvedValue(q.client);
    await clearGrantedMarker("o1");
    expect(q.calls.some(([name]) => name === "update")).toBe(false);
  });

  it("removes only the marker it was given", async () => {
    const q = builder({ data: null, error: null });
    m.createServiceClient.mockResolvedValue(q.client);
    await removeClosingMarker("o1", "marker", "a note");
    expect(q.calls).toContainEqual(["update", [{ problem: "a note" }]]);
    expect(q.calls).toContainEqual(["eq", ["problem", "marker"]]);
  });

  it("throws when a marker or alert write fails", async () => {
    m.createServiceClient.mockResolvedValue(
      builder({ data: null, error: { message: "boom" } }).client,
    );
    await expect(markAlertUnsent("o1", "x")).rejects.toThrow("boom");
    await expect(markClosing("o1", null, "m")).rejects.toThrow("boom");
    await expect(removeClosingMarker("o1", "m", null)).rejects.toThrow("boom");
    await expect(clearGrantedMarker("o1")).rejects.toThrow("boom");
  });

  it("leaves the closing marker when a note is written or cleared", async () => {
    const calls = updates([], []);
    await setProblem("o1", "x");
    expect(calls()).toContainEqual(["is", ["problem", null]]);
    expect(calls()).toContainEqual([
      "not",
      ["problem", "like", "closing as refunded%"],
    ]);
  });

  it("counts the vendor's orders since a time", async () => {
    const q = builder({ count: 3, error: null } as never);
    m.createServiceClient.mockResolvedValue(q.client);
    expect(await countOrdersSince("v1", "2026-12-23T00:00:00Z")).toBe(3);
    expect(q.calls).toContainEqual([
      "gte",
      ["created_at", "2026-12-23T00:00:00Z"],
    ]);
  });
});

describe("listClaimedOrders", () => {
  it("reads paid-claimed orders oldest first", async () => {
    const { client, calls } = builder({ data: [ROW], error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(await listClaimedOrders()).toHaveLength(1);
    expect(calls).toContainEqual(["eq", ["status", "paid_claimed"]]);
    expect(calls).toContainEqual([
      "order",
      ["created_at", { ascending: true }],
    ]);
  });
});

describe("returnToPending", () => {
  it("moves only a paid-claimed order", async () => {
    const { client, calls } = builder({ data: [{ id: "o1" }], error: null });
    m.createServiceClient.mockResolvedValue(client);
    expect(await returnToPending("o1")).toBe("moved");
    expect(calls).toContainEqual(["eq", ["status", "paid_claimed"]]);
  });

  it.each([
    ["lost", { data: [], error: null }],
    ["blocked", { data: null, error: { code: "23505", message: "dup" } }],
  ])("reports %s", async (outcome, result) => {
    m.createServiceClient.mockResolvedValue(builder(result).client);
    expect(await returnToPending("o1")).toBe(outcome);
  });
});
