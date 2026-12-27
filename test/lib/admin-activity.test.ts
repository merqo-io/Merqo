import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createServiceClientMock, getUserByIdMock } = vi.hoisted(() => ({
  createServiceClientMock: vi.fn(),
  getUserByIdMock: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: createServiceClientMock,
}));

import { listActivity } from "@/lib/admin-activity";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const VENDOR = "22222222-2222-4222-8222-222222222222";
const EMAIL: Record<string, string> = {
  [ADMIN]: "team@merqo.io",
  [VENDOR]: "shop@vendor.sg",
};
const STATE = { action: null, from: null, to: null, page: 1 };
const SHOWN = { hideViews: true };

type Call = [string, ...unknown[]];
let calls: Call[];

function answer(result: Record<string, unknown>) {
  const query: Record<string, unknown> = {
    then: (resolve: (value: unknown) => void) => resolve(result),
  };
  for (const name of ["select", "or", "in", "neq", "gte", "lt", "order"]) {
    query[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return query;
    };
  }
  query.range = (...args: unknown[]) => {
    calls.push(["range", ...args]);
    return query;
  };
  createServiceClientMock.mockResolvedValue({
    from: () => query,
    auth: { admin: { getUserById: getUserByIdMock } },
  });
}

const row = (over: Record<string, unknown>) => ({
  id: "r1",
  admin_id: ADMIN,
  action: "grant_subscription",
  target_id: null,
  detail: null,
  created_at: "2026-08-01T00:00:00Z",
  ...over,
});

const named = (name: string) => calls.filter(([method]) => method === name);

describe("listActivity", () => {
  beforeEach(() => {
    calls = [];
    createServiceClientMock.mockReset();
    getUserByIdMock.mockReset().mockImplementation(async (id: string) => ({
      data: { user: EMAIL[id] ? { email: EMAIL[id] } : null },
      error: null,
    }));
  });

  it("pages newest first with a stable order and the total from SQL", async () => {
    answer({ data: [row({})], count: 80, error: null });

    const result = await listActivity({ ...STATE, page: 2 }, SHOWN);

    expect(result?.total).toBe(80);
    expect(named("order")).toEqual([
      ["order", "created_at", { ascending: false }],
      ["order", "id", { ascending: false }],
    ]);
    const [[, start, end]] = named("range") as [string, number, number][];
    expect(start).toBe(end - start + 1);
  });

  it("filters by action and Singapore days", async () => {
    answer({ data: [], count: 0, error: null });

    await listActivity(
      {
        ...STATE,
        action: "record_payment",
        from: "2026-08-01",
        to: "2026-08-01",
      },
      SHOWN,
    );

    expect(named("in")).toEqual([["in", "action", ["record_payment"]]]);
    expect(named("gte")).toEqual([
      ["gte", "created_at", "2026-07-31T16:00:00.000Z"],
    ]);
    expect(named("lt")).toEqual([
      ["lt", "created_at", "2026-08-01T16:00:00.000Z"],
    ]);
  });

  it("hides view events in SQL, unless shown or asked for by name", async () => {
    answer({ data: [], count: 0, error: null });
    await listActivity(STATE, SHOWN);
    expect(named("neq")).toEqual([["neq", "action", "view_vendor"]]);

    calls = [];
    await listActivity(STATE, { hideViews: false });
    await listActivity({ ...STATE, action: "view_vendor" }, SHOWN);
    expect(named("neq")).toEqual([]);
  });

  it("scopes to a vendor by account id, email and email hash", async () => {
    answer({ data: [], count: 0, error: null });

    const result = await listActivity({ ...STATE, vendor: VENDOR }, SHOWN);

    const hash = createHash("sha256")
      .update("shop@vendor.sg")
      .digest("hex")
      .slice(0, 12);
    expect(named("or")).toEqual([
      [
        "or",
        `target_id.eq.${VENDOR},admin_id.eq.${VENDOR},detail->>email.eq."shop@vendor.sg",detail->>email_hash.eq.${hash}`,
      ],
    ]);
    expect(result?.vendorName).toBe("shop@vendor.sg");
  });

  it("gives an empty log for a vendor that is not a UUID", async () => {
    const result = await listActivity(
      { ...STATE, vendor: "x),id.neq.(y" },
      SHOWN,
    );

    expect(result).toEqual({ rows: [], total: 0, vendorName: null });
    expect(createServiceClientMock).not.toHaveBeenCalled();
  });

  it("returns null when the read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    answer({ data: null, count: null, error: { message: "down" } });

    expect(await listActivity(STATE, SHOWN)).toBeNull();
  });

  it("keeps the total for a page past the end", async () => {
    answer({ data: null, count: 3, error: { code: "PGRST103" } });
    // The head count goes through the same query, so only its error differs.
    const results = [
      { data: null, count: null, error: { code: "PGRST103" } },
      { data: null, count: 3, error: null },
    ];
    const query: Record<string, unknown> = {
      then: (resolve: (value: unknown) => void) => resolve(results.shift()),
    };
    for (const name of ["select", "neq", "order", "range"]) {
      query[name] = () => query;
    }
    createServiceClientMock.mockResolvedValue({ from: () => query });

    expect(await listActivity({ ...STATE, page: 9 }, SHOWN)).toEqual({
      rows: [],
      total: 3,
    });
  });

  it("shows only allowlisted detail", async () => {
    answer({
      data: [
        row({
          detail: {
            email: "shop@vendor.sg",
            plan: "pro",
            price_cents: 1200,
            phone: "91234567",
            uen: "53312345A",
            paynow: "53312345A",
            email_hash: "abc123",
            reason: "Asked by a@b.sg on +65 9123 4567",
          },
        }),
      ],
      count: 1,
      error: null,
    });

    const [entry] = (await listActivity(STATE, SHOWN))!.rows;

    expect(entry.actor).toBe("team@merqo.io");
    expect(entry.detail).toBe("Plan: pro, Price: $12.00");
    expect(entry.reason).toBe("Asked by [email] on [number]");
    expect(entry.target).toBe("shop@vendor.sg");
    expect(entry.targetHref).toBe("/admin/vendors/shop%40vendor.sg");
  });

  it.each([
    ["paid 2026-12-27", "paid 2026-12-27"],
    ["call 9123.4567", "call [number]"],
    ["call +65 9123 4567", "call [number]"],
    ["2026-12-27 9123-4567", "2026-12-27 [number]"],
    [
      "order 12345678-1234-4123-8123-123456789012",
      "order 12345678-1234-4123-8123-123456789012",
    ],
    ["refunded $12345678", "refunded $12345678"],
    ["refunded SGD 1,234,567.50", "refunded SGD 1,234,567.50"],
    ["refunded 1234567.50", "refunded 1234567.50"],
    ["uen 201912345A", "uen [number]"],
  ])("masks only contact numbers in the reason %s", async (reason, shown) => {
    answer({ data: [row({ detail: { reason } })], count: 1, error: null });

    const [entry] = (await listActivity(STATE, SHOWN))!.rows;

    expect(entry.reason).toBe(shown);
  });

  it("filters and labels a retired name with its capability", async () => {
    answer({
      data: [row({ action: "resolve_support_message" })],
      count: 1,
      error: null,
    });

    const result = await listActivity(
      { ...STATE, action: "merqo.support.resolve" },
      SHOWN,
    );

    expect(named("in")).toEqual([
      ["in", "action", ["merqo.support.resolve", "resolve_support_message"]],
    ]);
    expect(result?.rows[0].action).toBe("merqo.support.resolve");
  });

  it("names a vendor target from its account", async () => {
    answer({
      data: [
        row({
          action: "record_payment",
          target_id: VENDOR,
          detail: { amount_cents: 500, method: "paynow" },
        }),
      ],
      count: 1,
      error: null,
    });

    const [entry] = (await listActivity(STATE, SHOWN))!.rows;

    expect(entry.target).toBe("shop@vendor.sg");
    expect(entry.targetHref).toBe("/admin/vendors/shop%40vendor.sg");
    expect(entry.detail).toBe("Method: paynow, Amount: $5.00");
  });
});
