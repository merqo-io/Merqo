import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createServiceClientMock, getUserByIdMock, listUsersMock } = vi.hoisted(
  () => ({
    createServiceClientMock: vi.fn(),
    getUserByIdMock: vi.fn(),
    listUsersMock: vi.fn(),
  }),
);
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: createServiceClientMock,
}));

import { ADMIN_PAGE_SIZE } from "@merqo/ui/admin";
import { listActivity } from "@/lib/admin-activity";
import { admin, FILTER_ACTIONS } from "@/lib/admin-manifest";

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
    from: (table: string) =>
      table === "admin_audit" ? query : recordQuery(table),
    auth: {
      admin: { getUserById: getUserByIdMock, listUsers: listUsersMock },
    },
  });
}

// The vendor's own rows in each table an audit row can point at.
let records: Partial<Record<string, string[]>>;

function recordQuery(table: string) {
  let from = 0;
  const query: Record<string, unknown> = {
    then: (resolve: (value: unknown) => void) =>
      resolve({
        data: (records[table] ?? []).slice(from).map((id) => ({ id })),
        error: null,
      }),
    select: () => query,
    order: () => query,
    eq: (column: string, value: string) => {
      calls.push(["eq", table, column, value]);
      return query;
    },
    range: (start: number) => {
      from = start;
      return query;
    },
  };
  return query;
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
    records = {};
    listUsersMock.mockReset().mockImplementation(async ({ page }) => ({
      data: {
        users:
          page === 1
            ? Object.entries(EMAIL).map(([id, email]) => ({ id, email }))
            : [],
      },
      error: null,
    }));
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
        `target_id.eq.${VENDOR},detail->>email.eq."shop@vendor.sg",detail->>email_hash.eq.${hash}`,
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
    expect(entry.targetHref).toBe(`/admin/vendors/${VENDOR}`);
  });

  it.each([
    [
      "billing_opens_at",
      "2026-12-31T16:00:00.000Z",
      "Billing opens: 2027-01-01",
    ],
    ["starts_at", "2026-11-16T16:00:00+00:00", "Starts: 2026-11-17"],
    ["received_on", "2026-12-31", "Received: 2026-12-31"],
    ["billing_opens_at", "2026-13-45T00:00:00Z", null],
  ])("shows %s %s as a Singapore day", async (field, value, shown) => {
    answer({
      data: [row({ detail: { [field]: value } })],
      count: 1,
      error: null,
    });

    const [entry] = (await listActivity(STATE, SHOWN))!.rows;

    expect(entry.detail ?? null).toBe(shown);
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
    expect(entry.targetHref).toBe(`/admin/vendors/${VENDOR}`);
    expect(entry.detail).toBe("Method: paynow, Amount: $5.00");
  });

  it.each([
    ["check_first_order", "merqo.trial.check-first-order"],
    ["set_trial_uen", "merqo.trial.set-uen"],
    ["override_trial", "merqo.trial.override"],
  ])("names the vendor of %s under both its names", async (old, name) => {
    for (const action of [old, name]) {
      answer({
        data: [row({ action, target_id: VENDOR, detail: {} })],
        count: 1,
        error: null,
      });

      const [entry] = (await listActivity(STATE, SHOWN))!.rows;

      expect(entry.action).toBe(name);
      expect(entry.targetHref).toBe(`/admin/vendors/${VENDOR}`);
    }
  });

  it("names and links the vendor a page view was of", async () => {
    answer({
      data: [
        row({
          action: "view_vendor",
          target_id: VENDOR,
          detail: { email_hash: "0123456789ab" },
        }),
      ],
      count: 1,
      error: null,
    });

    const [entry] = (await listActivity(
      { ...STATE, action: "view_vendor" },
      SHOWN,
    ))!.rows;

    expect(entry.target).toBe("shop@vendor.sg");
    expect(entry.targetHref).toBe(`/admin/vendors/${VENDOR}`);
  });

  it("leaves the target blank for a page view recorded without one", async () => {
    answer({
      data: [
        row({ action: "view_vendor", detail: { email_hash: "0123456789ab" } }),
      ],
      count: 1,
      error: null,
    });

    const [entry] = (await listActivity(
      { ...STATE, action: "view_vendor" },
      SHOWN,
    ))!.rows;

    expect(entry.target).toBeNull();
    expect(entry.targetHref).toBeUndefined();
  });
});

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("listActivity vendor records", () => {
  beforeEach(() => {
    calls = [];
    records = {};
    getUserByIdMock.mockReset().mockImplementation(async (id: string) => ({
      data: { user: EMAIL[id] ? { email: EMAIL[id] } : null },
      error: null,
    }));
    listUsersMock.mockReset().mockResolvedValue({
      data: { users: [] },
      error: null,
    });
  });

  it("matches rows that only name one of the vendor's records", async () => {
    records = {
      subscriptions: [uuid(1)],
      event_passes: [uuid(2)],
      plan_orders: [uuid(3)],
      subscription_requests: [uuid(4)],
      support_messages: [uuid(5)],
    };
    answer({ data: [], count: 0, error: null });

    await listActivity({ ...STATE, vendor: VENDOR }, SHOWN);

    expect(named("or")[0][1]).toContain(
      `,target_id.in.(${[1, 2, 3, 4, 5].map(uuid).join(",")})`,
    );
    expect(named("eq")).toEqual(
      expect.arrayContaining([
        ["eq", "subscriptions", "vendor_id", VENDOR],
        ["eq", "event_passes", "vendor_id", VENDOR],
        ["eq", "plan_orders", "vendor_id", VENDOR],
        ["eq", "subscription_requests", "vendor_id", VENDOR],
        ["eq", "support_messages", "user_id", VENDOR],
      ]),
    );
  });

  it("splits a long id list into several requests and pages the union", async () => {
    const orders = Array.from({ length: 250 }, (_, n) => uuid(n + 1));
    records = { plan_orders: orders };
    // 60 rows: 40 found by the vendor's own filter, 30 by id, 10 by both.
    const audit = Array.from({ length: 60 }, (_, n) =>
      row({
        id: uuid(1000 + n),
        created_at: `2026-08-01T00:00:${String(n).padStart(2, "0")}+00:00`,
      }),
    );
    const chunks: string[][] = [];
    const auditQuery = () => {
      let found = audit;
      let from = 0;
      const query: Record<string, unknown> = {
        then: (resolve: (value: unknown) => void) =>
          resolve({ data: found.slice(from), error: null }),
        select: () => query,
        neq: () => query,
        order: () => query,
        or: () => {
          found = audit.slice(0, 40);
          return query;
        },
        in: (column: string, values: string[]) => {
          if (column === "target_id") {
            if (!chunks.some((c) => c[0] === values[0])) chunks.push(values);
            found = values[0] === orders[200] ? audit.slice(30) : [];
          } else {
            found = audit.filter((r) => values.includes(r.id as string));
          }
          return query;
        },
        range: (start: number) => {
          from = start;
          return query;
        },
      };
      return query;
    };
    createServiceClientMock.mockResolvedValue({
      from: (table: string) =>
        table === "admin_audit" ? auditQuery() : recordQuery(table),
      auth: { admin: { getUserById: getUserByIdMock } },
    });

    const result = await listActivity(
      { ...STATE, vendor: VENDOR, page: 3 },
      SHOWN,
    );

    expect(chunks.map((c) => c.length)).toEqual([100, 100, 50]);
    expect(chunks.flat()).toEqual(orders);
    expect(result?.total).toBe(60);
    // The third page holds what is left after two full ones.
    expect(result?.rows.length).toBe(60 - 2 * ADMIN_PAGE_SIZE);
  });

  it("returns null when a record read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failed: Record<string, unknown> = {
      then: (resolve: (value: unknown) => void) =>
        resolve({ data: null, error: { message: "down" } }),
    };
    for (const name of ["select", "eq", "order", "range"]) {
      failed[name] = () => failed;
    }
    createServiceClientMock.mockResolvedValue({
      from: () => failed,
      auth: { admin: { getUserById: getUserByIdMock } },
    });

    expect(await listActivity({ ...STATE, vendor: VENDOR }, SHOWN)).toBeNull();
  });

  it("still shows the log, as plain text, when the id lookup fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    listUsersMock.mockResolvedValue({
      data: { users: [] },
      error: { message: "down" },
    });
    answer({
      data: [row({ detail: { email: "shop@vendor.sg" } })],
      count: 1,
      error: null,
    });

    const result = await listActivity(STATE, SHOWN);

    expect(result?.rows[0].target).toBe("shop@vendor.sg");
    expect(result?.rows[0].targetHref).toBeUndefined();
    expect(JSON.stringify(log.mock.calls)).not.toContain("@");
    log.mockRestore();
  });

  it("prints an address with no account without a link", async () => {
    answer({
      data: [
        row({ detail: { email: "gone@vendor.sg" } }),
        row({ id: "r2", detail: { email: "gone@vendor.sg" } }),
      ],
      count: 2,
      error: null,
    });

    const result = await listActivity(STATE, SHOWN);

    expect(result?.rows.map((r) => r.target)).toEqual([
      "gone@vendor.sg",
      "gone@vendor.sg",
    ]);
    expect(result?.rows.every((r) => !r.targetHref)).toBe(true);
    expect(listUsersMock).toHaveBeenCalledTimes(1);
  });
});

describe("listActivity, payment and subscription capabilities", () => {
  const SUB = "33333333-3333-4333-8333-333333333333";

  beforeEach(() => {
    calls = [];
    records = {};
    listUsersMock.mockReset().mockResolvedValue({
      data: { users: [{ id: VENDOR, email: EMAIL[VENDOR] }] },
      error: null,
    });
    getUserByIdMock.mockReset().mockImplementation(async (id: string) => ({
      data: { user: EMAIL[id] ? { email: EMAIL[id] } : null },
      error: null,
    }));
  });

  it.each([
    ["merqo.payment.record", "record_payment"],
    ["merqo.payment.delete", "delete_payment"],
    ["merqo.subscription.pause", "pause_subscription"],
    ["merqo.subscription.end-pause", "end_pause"],
    ["merqo.subscription.upgrade", "upgrade_subscription"],
    ["merqo.subscription.schedule-change", "schedule_plan_change"],
    ["merqo.subscription.clear-schedule", "clear_scheduled_plan"],
  ])("files %s and %s under one name", async (current, retired) => {
    answer({ data: [row({ action: retired })], count: 1, error: null });

    const result = await listActivity({ ...STATE, action: current }, SHOWN);

    expect(named("in")).toEqual([["in", "action", [current, retired]]]);
    expect(result?.rows[0].action).toBe(current);
  });

  it("links a payment row to the vendor it targets", async () => {
    answer({
      data: [row({ action: "merqo.payment.record", target_id: VENDOR })],
      count: 1,
      error: null,
    });

    const result = await listActivity(STATE, SHOWN);

    expect(result?.rows[0]).toMatchObject({
      target: "shop@vendor.sg",
      targetHref: `/admin/vendors/${VENDOR}`,
    });
  });

  it("names and links the vendor of a row that targets a subscription", async () => {
    answer({
      data: [
        row({
          action: "merqo.subscription.upgrade",
          target_id: SUB,
          detail: { email: "shop@vendor.sg", outcome: "completed" },
        }),
      ],
      count: 1,
      error: null,
    });

    const result = await listActivity(STATE, SHOWN);

    expect(result?.rows[0]).toMatchObject({
      target: "shop@vendor.sg",
      targetHref: `/admin/vendors/${VENDOR}`,
    });
  });

  it("shows a runner outcome once and keeps an older one in the summary", async () => {
    answer({
      data: [
        row({ id: "a", detail: { outcome: "failed" } }),
        row({ id: "b", detail: { outcome: "confirmed_in_paykit" } }),
      ],
      count: 2,
      error: null,
    });

    const result = await listActivity(STATE, SHOWN);

    expect(result?.rows[0].outcome).toBe("failed");
    expect(result?.rows[0].detail).toBeUndefined();
    expect(result?.rows[1].detail).toBe("Outcome: confirmed in paykit");
  });

  it("finds the new rows with the vendor filter", async () => {
    answer({ data: [], count: 0, error: null });
    records = { subscriptions: [SUB] };

    await listActivity({ ...STATE, vendor: VENDOR }, SHOWN);

    const [[, filter]] = named("or") as [string, string][];
    expect(filter).toContain(`target_id.eq.${VENDOR}`);
    expect(filter).toContain('detail->>email.eq."shop@vendor.sg"');
    expect(filter).toContain(`target_id.in.(${SUB})`);
  });

  it.each([
    ["grant_subscription", "merqo.subscription.grant", "Grant subscription"],
    ["cancel_subscription", "merqo.subscription.cancel", "Cancel subscription"],
    [
      "refund_end_subscription",
      "merqo.subscription.refund-end",
      "Refund and end subscription",
    ],
    [
      "repush_entitlements",
      "merqo.entitlements.repush",
      "Re-push entitlements",
    ],
  ])("files %s rows with %s", async (old, current, label) => {
    answer({
      data: [row({ id: "a", action: current }), row({ id: "b", action: old })],
      count: 2,
      error: null,
    });

    const result = await listActivity({ ...STATE, action: current }, SHOWN);

    expect(named("in")).toEqual([["in", "action", [current, old]]]);
    expect(result?.rows.map((r) => r.action)).toEqual([current, current]);
    expect(admin.capabilities).toHaveProperty([current, "label"], label);
    expect(FILTER_ACTIONS.map((a) => a.name)).not.toContain(old);
  });

  it.each(["merqo.subscription.grant", "merqo.entitlements.repush"])(
    "links a %s row to the vendor it targets",
    async (action) => {
      answer({
        data: [row({ action, target_id: VENDOR })],
        count: 1,
        error: null,
      });

      const result = await listActivity(STATE, SHOWN);

      expect(result?.rows[0]).toMatchObject({
        target: "shop@vendor.sg",
        targetHref: `/admin/vendors/${VENDOR}`,
      });
    },
  );

  it("says when a grant left the old plan open", async () => {
    answer({
      data: [
        row({
          action: "merqo.subscription.grant",
          detail: { old_plan_still_open: true },
        }),
      ],
      count: 1,
      error: null,
    });

    const result = await listActivity(STATE, SHOWN);

    expect(result?.rows[0].detail).toBe("Old plan still open: yes");
  });

  it("says when a grant could not confirm the old plan", async () => {
    answer({
      data: [
        row({
          action: "merqo.subscription.grant",
          detail: { old_plan_unconfirmed: true },
        }),
      ],
      count: 1,
      error: null,
    });

    const result = await listActivity(STATE, SHOWN);

    expect(result?.rows[0].detail).toBe("Old plan status unconfirmed: yes");
  });
});

describe("listActivity, team rows", () => {
  beforeEach(() => {
    calls = [];
    createServiceClientMock.mockReset();
    records = {};
    listUsersMock.mockReset().mockResolvedValue({
      data: { users: [] },
      error: null,
    });
    getUserByIdMock.mockReset().mockImplementation(async (id: string) => ({
      data: { user: EMAIL[id] ? { email: EMAIL[id] } : null },
      error: null,
    }));
  });

  const COLLEAGUE = "33333333-3333-4333-8333-333333333333";

  it.each([
    "add_team_member",
    "remove_team_member",
    "merqo.team.add",
    "merqo.team.remove",
  ])("never links a %s row to a vendor page", async (action) => {
    answer({
      data: [
        row({ action, target_id: VENDOR, detail: { email: EMAIL[VENDOR] } }),
        row({
          id: "r2",
          action,
          target_id: COLLEAGUE,
          detail: { email: "new@merqo.io" },
        }),
      ],
      count: 2,
      error: null,
    });

    const [known, gone] = (await listActivity(STATE, SHOWN))!.rows;

    expect(known.target).toBe(EMAIL[VENDOR]);
    expect(known.targetHref).toBeUndefined();
    expect(gone.target).toBe(COLLEAGUE);
    expect(gone.targetHref).toBeUndefined();
    expect(listUsersMock).not.toHaveBeenCalled();
  });

  it.each([
    ["merqo.team.add", "add_team_member"],
    ["merqo.team.remove", "remove_team_member"],
    ["merqo.billing.set-opens-at", "set_billing_opens_at"],
    ["merqo.billing.set-revenue-cap", "set_revenue_cap"],
  ])("files the older rows under %s", async (action, retired) => {
    answer({ data: [], count: 0, error: null });

    await listActivity({ ...STATE, action }, SHOWN);

    expect(named("in")).toContainEqual(["in", "action", [action, retired]]);
    expect(FILTER_ACTIONS.map(({ name }) => name)).not.toContain(retired);
  });
});
