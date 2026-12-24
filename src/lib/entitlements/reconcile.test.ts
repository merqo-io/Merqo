import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EntitlementPayload } from "./contract";

const mocks = vi.hoisted(() => ({
  derive: vi.fn(),
  push: vi.fn(),
  findVendorId: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
}));
vi.mock("./push", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./push")>()),
  deriveVendorPushes: mocks.derive,
  pushAndRecord: mocks.push,
}));
vi.mock("./store", () => ({ findVendorId: mocks.findVendorId }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: async () => ({
    from: mocks.from,
    auth: { admin: { getUserById: mocks.getUser } },
  }),
}));

import {
  needsHubPush,
  needsPush,
  reconcileEntitlements,
  resyncFailedKits,
  type StoredSync,
} from "./reconcile";

function payload(
  kit: string,
  extra: Partial<EntitlementPayload> = {},
): EntitlementPayload {
  return {
    email: "v@x.sg",
    kit,
    tier: "paid",
    founder: false,
    stats_window: "24h",
    event_pass: {
      starts_at: "2026-12-01T00:00:00.000Z",
      ends_at: "2026-12-02T00:00:00.000Z",
    },
    valid_until: "2027-01-01T00:00:00.000Z",
    issued_at: "2026-12-24T03:00:00.000Z",
    ...extra,
  };
}

/** What `payload(kit)` looks like after a jsonb round trip on an earlier day. */
function roundTripped(kit: string) {
  return {
    kit,
    tier: "paid",
    email: "v@x.sg",
    valid_until: "2027-01-01T08:00:00+08:00",
    issued_at: "2026-11-01T00:00:00.000Z",
    event_pass: {
      ends_at: "2026-12-02T00:00:00+00:00",
      starts_at: "2026-12-01T00:00:00+00:00",
    },
    founder: false,
    stats_window: "24h",
  };
}

function row(
  kit: string,
  lastStatus: StoredSync["lastStatus"] = "ok",
  lastHttpStatus: number | null = 200,
  stored: unknown = roundTripped(kit),
): StoredSync {
  return {
    lastStatus,
    lastHttpStatus,
    lastAttemptAt: "2026-12-01T00:00:00.000Z",
    payload: stored,
  };
}

const changed = (kit: string) => ({ ...roundTripped(kit), tier: "free" });

describe("needsPush", () => {
  const next = payload("loopkit");

  it("ignores key order, timestamp format and issued_at", () => {
    expect(needsPush(row("loopkit"), next)).toBe(false);
  });

  it.each([
    ["no row", undefined],
    ["a failed push", row("loopkit", "failed", 503)],
    ["a network failure", row("loopkit", "failed", null)],
    ["a changed payload", row("loopkit", "ok", 200, changed("loopkit"))],
    ["a changed 404", row("loopkit", "failed", 404, changed("loopkit"))],
    ["an unchanged 404 on a paid plan", row("loopkit", "failed", 404)],
    ["an unchanged skipped row", row("loopkit", "skipped", null)],
  ])("pushes for %s", (_name, stored) => {
    expect(needsPush(stored, next)).toBe(true);
  });

  it("leaves an unchanged unknown-vendor row on a free payload alone", () => {
    const free = payload("loopkit", { tier: "free", event_pass: null });
    const stored = row("loopkit", "failed", 404, free);
    expect(needsPush(stored, free)).toBe(false);
  });

  it.each([
    ["a founder", { founder: true }],
    [
      "a coming event pass",
      {
        event_pass: {
          starts_at: "2027-01-01T00:00:00.000Z",
          ends_at: "2027-01-02T00:00:00.000Z",
        },
      },
    ],
  ])("retries an unchanged 404 for %s", (_name, extra) => {
    const owed = payload("loopkit", {
      tier: "free",
      event_pass: null,
      ...extra,
    });
    expect(needsPush(row("loopkit", "failed", 404, owed), owed)).toBe(true);
  });

  it("notices a cleared valid_until or event pass", () => {
    expect(
      needsPush(row("loopkit"), payload("loopkit", { valid_until: null })),
    ).toBe(true);
    expect(
      needsPush(row("loopkit"), payload("loopkit", { event_pass: null })),
    ).toBe(true);
  });
});

describe("needsHubPush", () => {
  const next = payload("loopkit");

  it("sends only failed kits", () => {
    expect(needsHubPush(undefined, next, true)).toBe(false);
    expect(
      needsHubPush(row("loopkit", "ok", 200, changed("loopkit")), next, true),
    ).toBe(false);
    expect(needsHubPush(row("loopkit", "failed", 500), next, false)).toBe(true);
  });

  it("sends an unknown-vendor kit once the vendor joins it, paid or not", () => {
    const notFound = row("loopkit", "failed", 404);
    expect(needsHubPush(notFound, next, false)).toBe(false);
    expect(needsHubPush(notFound, next, true)).toBe(true);
  });
});

interface Tables {
  sync?: Record<string, unknown>[];
  subscriptions?: Record<string, unknown>[];
}

function dbRow(
  vendorId: string,
  kit: string,
  status: StoredSync["lastStatus"] = "ok",
  http: number | null = 200,
) {
  return {
    vendor_id: vendorId,
    kit_slug: kit,
    payload: roundTripped(kit),
    last_status: status,
    last_http_status: http,
    last_attempt_at: "2026-12-01T00:00:00.000Z",
  };
}

function attemptedAt(at: string, row: ReturnType<typeof dbRow>) {
  return { ...row, last_attempt_at: at };
}

/** A query builder that pages like PostgREST with a 2-row ceiling. */
function tables({ sync = [], subscriptions = [] }: Tables) {
  mocks.from.mockImplementation((table: string) => {
    let rows = table === "entitlement_sync" ? sync : subscriptions;
    const query = {
      select: () => query,
      order: () => query,
      eq: (column: string, value: unknown) => {
        rows = rows.filter((r) => !(column in r) || r[column] === value);
        return query;
      },
      range: async (from: number) => ({
        data: rows.slice(from, from + 2),
        error: null,
      }),
      then: (resolve: (v: unknown) => unknown) =>
        resolve({ data: rows, error: null }),
    };
    return query;
  });
}

const target = (slug: string) => ({
  slug,
  app_url: null,
  provision_secret: null,
});
const pushes = (...kits: string[]) =>
  kits.map((kit) => ({ target: target(kit), payload: payload(kit) }));
const pushed = () =>
  mocks.push.mock.calls.map(([id, p]) => `${id}:${p.target.slug}`).sort();

beforeEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
  mocks.getUser.mockImplementation(async (id: string) => ({
    data: { user: { email: `${id}@x.sg` } },
    error: null,
  }));
  mocks.derive.mockImplementation(async () => pushes("qkit", "loopkit"));
  mocks.push.mockImplementation(async (_id, p) => ({
    kit: p.target.slug,
    result: { ok: true, status: 200 },
  }));
});

describe("reconcileEntitlements", () => {
  it("pushes failed, changed and missing kits for every page of vendors", async () => {
    tables({
      sync: [
        dbRow("a", "qkit"),
        dbRow("a", "loopkit"),
        dbRow("b", "qkit", "failed", 500),
        dbRow("b", "loopkit", "failed", 404),
        { ...dbRow("c", "qkit"), payload: changed("qkit") },
        dbRow("c", "loopkit"),
      ],
      subscriptions: [{ vendor_id: "a" }, { vendor_id: "d" }],
    });

    await expect(reconcileEntitlements({ budgetMs: 5000 })).resolves.toEqual({
      checked: 4,
      pushed: 5,
      failed: 0,
      unknown: 0,
      skipped: 0,
      remaining: 0,
    });
    expect(pushed()).toEqual([
      "b:loopkit",
      "b:qkit",
      "c:qkit",
      "d:loopkit",
      "d:qkit",
    ]);
  });

  it("orders retryable failures, then unsent, then oldest attempt", async () => {
    tables({
      sync: [
        attemptedAt("2026-12-20T00:00:00Z", dbRow("new-ok", "qkit", "ok", 200)),
        attemptedAt("2026-12-01T00:00:00Z", dbRow("old-ok", "qkit", "ok", 200)),
        attemptedAt(
          "2026-12-10T00:00:00Z",
          dbRow("unknown", "qkit", "failed", 404),
        ),
        attemptedAt(
          "2026-12-22T00:00:00Z",
          dbRow("new-fail", "qkit", "failed", null),
        ),
        attemptedAt(
          "2026-12-21T00:00:00Z",
          dbRow("old-fail", "qkit", "failed", 500),
        ),
      ],
      subscriptions: [{ vendor_id: "unsent" }],
    });

    await reconcileEntitlements({ budgetMs: 5000 });

    expect(mocks.getUser.mock.calls.map(([id]) => id)).toEqual([
      "old-fail",
      "new-fail",
      "unsent",
      "old-ok",
      "unknown",
      "new-ok",
    ]);
  });

  it("stops at the time budget and reports what is left", async () => {
    vi.useFakeTimers();
    tables({
      subscriptions: Array.from({ length: 10 }, (_, i) => ({
        vendor_id: `v${i}`,
      })),
    });
    mocks.derive.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 600));
      return pushes("qkit");
    });

    const run = reconcileEntitlements({ budgetMs: 1000 });
    await vi.runAllTimersAsync();

    // Two rounds of four start inside the budget.
    await expect(run).resolves.toEqual({
      checked: 8,
      pushed: 8,
      failed: 0,
      unknown: 0,
      skipped: 0,
      remaining: 2,
    });
  });

  it("keeps a hung push inside the budget and counts who is left", async () => {
    vi.useFakeTimers();
    tables({
      subscriptions: Array.from({ length: 10 }, (_, i) => ({
        vendor_id: `v${i}`,
      })),
    });
    mocks.derive.mockResolvedValue(pushes("qkit"));
    mocks.push.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 10_600));
      return {
        kit: "qkit",
        result: { ok: false, status: null, kind: "network" },
      };
    });

    const started = Date.now();
    const run = reconcileEntitlements({ budgetMs: 1000 });
    await vi.runAllTimersAsync();

    await expect(run).resolves.toMatchObject({
      checked: 4,
      failed: 4,
      remaining: 6,
    });
    expect(Date.now() - started).toBe(10_600);
  });

  it("counts one vendor's error and carries on", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    tables({
      subscriptions: [
        { vendor_id: "a" },
        { vendor_id: "b" },
        { vendor_id: "c" },
      ],
    });
    mocks.derive.mockImplementation(async ({ id }: { id: string }) => {
      if (id === "a") throw new Error("boom");
      return pushes("qkit", "loopkit", "paykit");
    });
    mocks.push.mockImplementation(async (id: string, p) => {
      if (id === "b" && p.target.slug === "qkit") throw new Error("boom");
      if (id === "b" && p.target.slug === "loopkit")
        return {
          kit: "loopkit",
          result: { ok: false, status: 500, kind: "http" },
        };
      if (id === "b")
        return {
          kit: "paykit",
          result: { ok: false, status: null, kind: "unconfigured" },
        };
      return { kit: p.target.slug, result: { ok: true, status: 200 } };
    });

    await expect(reconcileEntitlements({ budgetMs: 5000 })).resolves.toEqual({
      checked: 3,
      pushed: 3,
      failed: 3,
      unknown: 0,
      skipped: 0,
      remaining: 0,
    });
    expect(log).toHaveBeenCalledWith(
      "entitlement reconcile: vendor failed",
      "a",
      expect.any(Error),
    );
    log.mockRestore();
  });

  it("skips a vendor whose account is gone", async () => {
    tables({ subscriptions: [{ vendor_id: "a" }] });
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: { status: 404, message: "not found" },
    });

    await expect(
      reconcileEntitlements({ budgetMs: 5000 }),
    ).resolves.toMatchObject({ checked: 1, failed: 0 });
    expect(mocks.derive).not.toHaveBeenCalled();
  });
});

/** A store that pushes write back to, so consecutive runs see each other. */
function world(
  vendors: string[],
  kits: string[],
  down: (key: string) => number,
) {
  const sync: ReturnType<typeof dbRow>[] = [];
  const sent: string[] = [];
  let day = 1;
  tables({ sync, subscriptions: vendors.map((vendor_id) => ({ vendor_id })) });
  mocks.derive.mockImplementation(async () => pushes(...kits));
  mocks.push.mockImplementation(async (id: string, p) => {
    const kit = p.target.slug;
    const http = down(`${id}:${kit}`);
    const at = `2026-12-${String(day).padStart(2, "0")}T03:00:00Z`;
    const status = http === 200 ? "ok" : "failed";
    const next = attemptedAt(at, dbRow(id, kit, status, http));
    const index = sync.findIndex(
      (r) => r.vendor_id === id && r.kit_slug === kit,
    );
    if (index < 0) sync.push(next);
    else sync[index] = next;
    if (http === 200) sent.push(`${id}:${kit}`);
    return {
      kit,
      result:
        http === 200
          ? { ok: true, status: 200 }
          : { ok: false, status: http, kind: "http" },
    };
  });
  return {
    sent,
    async run() {
      const summary = await reconcileEntitlements({ budgetMs: 5000 });
      day++;
      return summary;
    },
  };
}

const VENDORS = Array.from({ length: 12 }, (_, i) => `v${i + 10}`);

describe("reconcileEntitlements across runs", () => {
  it("stops calling a dead kit but still pushes the healthy ones", async () => {
    const { sent, run } = world(VENDORS, ["qkit", "loopkit"], (key) =>
      key.endsWith(":qkit") ? 503 : 200,
    );

    const first = await run();

    // Only the four vendors already in flight reach the dead kit.
    expect(first).toMatchObject({ pushed: 12, failed: 4, skipped: 8 });
    expect(sent).toHaveLength(12);
    const second = await run();
    expect(second).toMatchObject({ checked: 12, remaining: 0 });
    expect(second.failed + second.skipped).toBe(12);
  });

  it("reaches everyone past one vendor a kit always rejects", async () => {
    const { sent, run } = world(VENDORS, ["qkit"], (key) =>
      key === "v10:qkit" ? 500 : 200,
    );

    await run();
    await run();

    expect(new Set(sent).size).toBe(11);
  });

  it("retries a paid PrintKit 404 daily until the account exists", async () => {
    let printkit = 404;
    const { sent, run } = world(["a"], ["printkit"], () => printkit);

    await expect(run()).resolves.toMatchObject({ unknown: 1, failed: 0 });
    await expect(run()).resolves.toMatchObject({ unknown: 1, skipped: 0 });
    printkit = 200;
    await run();

    expect(sent).toEqual(["a:printkit"]);
  });

  it("does not retry a free 404", async () => {
    const { run } = world(["a"], ["loopkit"], () => 404);
    mocks.derive.mockResolvedValue([
      {
        target: target("loopkit"),
        payload: payload("loopkit", { tier: "free", event_pass: null }),
      },
    ]);
    // The stored payload must match the derived one for the second run.
    tables({
      sync: [
        {
          ...dbRow("a", "loopkit", "failed", 404),
          payload: {
            ...roundTripped("loopkit"),
            tier: "free",
            event_pass: null,
          },
        },
      ],
    });

    await expect(run()).resolves.toMatchObject({ unknown: 0, checked: 1 });
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("sends a skipped row once the kit is configured", async () => {
    tables({ sync: [dbRow("a", "qkit", "skipped", null)] });
    mocks.derive.mockResolvedValue(pushes("qkit"));

    await expect(
      reconcileEntitlements({ budgetMs: 5000 }),
    ).resolves.toMatchObject({ pushed: 1 });
  });
});

describe("resyncFailedKits", () => {
  beforeEach(() => {
    mocks.findVendorId.mockResolvedValue("a");
    mocks.derive.mockResolvedValue(
      pushes("qkit", "loopkit", "paykit", "stockkit", "printkit"),
    );
  });

  it("re-sends failed kits and the newly joined 404 kit only", async () => {
    tables({
      sync: [
        { ...dbRow("a", "qkit", "failed", 503) },
        { ...dbRow("a", "loopkit", "failed", 404) },
        { ...dbRow("a", "paykit", "failed", 404) },
        { ...dbRow("a", "stockkit"), payload: changed("stockkit") },
      ],
    });

    await resyncFailedKits("v@x.sg", ["loopkit", "printkit"]);

    expect(pushed()).toEqual(["a:loopkit", "a:qkit"]);
  });

  it("derives nothing when no push has failed", async () => {
    tables({ sync: [dbRow("a", "qkit")] });
    await resyncFailedKits("v@x.sg", ["qkit"]);
    expect(mocks.derive).not.toHaveBeenCalled();
  });

  it("does nothing for an unknown account and never throws", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.findVendorId.mockResolvedValueOnce(null);
    await resyncFailedKits("v@x.sg", []);
    mocks.findVendorId.mockRejectedValueOnce(new Error("down"));
    await expect(resyncFailedKits("v@x.sg", [])).resolves.toBeUndefined();
    expect(mocks.push).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
