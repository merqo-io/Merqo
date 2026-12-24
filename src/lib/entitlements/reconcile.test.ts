import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EntitlementPayload } from "./contract";

const mocks = vi.hoisted(() => ({
  derive: vi.fn(),
  push: vi.fn(),
  findVendorId: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
}));
vi.mock("./push", () => ({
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
  return { lastStatus, lastHttpStatus, payload: stored };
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
  ])("pushes for %s", (_name, stored) => {
    expect(needsPush(stored, next)).toBe(true);
  });

  it("leaves an unchanged unknown-vendor or skipped row alone", () => {
    expect(needsPush(row("loopkit", "failed", 404), next)).toBe(false);
    expect(needsPush(row("loopkit", "skipped", null), next)).toBe(false);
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

  it("sends an unknown-vendor kit once the vendor joins it", () => {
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
  };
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
  mocks.push.mockResolvedValue({ result: { ok: true, status: 200 } });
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
      pushed: 4,
      failed: 0,
      remaining: 0,
    });
    expect(pushed()).toEqual(["b:qkit", "c:qkit", "d:loopkit", "d:qkit"]);
  });

  it("starts with the vendors that have a retryable failure", async () => {
    tables({
      sync: [
        dbRow("a", "qkit"),
        dbRow("b", "qkit", "failed", 404),
        dbRow("z", "qkit", "failed", null),
      ],
    });

    await reconcileEntitlements({ budgetMs: 5000 });

    expect(mocks.getUser.mock.calls[0]).toEqual(["z"]);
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
      remaining: 2,
    });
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
        return { result: { ok: false, status: 500, kind: "http" } };
      if (id === "b")
        return { result: { ok: false, status: null, kind: "unconfigured" } };
      return { result: { ok: true, status: 200 } };
    });

    await expect(reconcileEntitlements({ budgetMs: 5000 })).resolves.toEqual({
      checked: 3,
      pushed: 3,
      failed: 3,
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
