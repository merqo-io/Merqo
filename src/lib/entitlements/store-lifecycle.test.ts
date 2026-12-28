import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: mocks.createServiceClient,
}));

import {
  PauseError,
  endPause,
  pauseSubscription,
  setScheduledPlan,
  upgradeSubscription,
} from "./store";

type Result = {
  data?: unknown;
  error?: { message: string } | null;
};

function chain(result: Result) {
  const resolved = { data: null, error: null, ...result };
  const q: Record<string, unknown> = {};
  for (const m of [
    "select",
    "eq",
    "insert",
    "update",
    "single",
    "maybeSingle",
  ]) {
    q[m] = vi.fn(() => q);
  }
  q.then = (resolve: (v: unknown) => unknown) => resolve(resolved);
  return q as Record<string, ReturnType<typeof vi.fn>> & PromiseLike<unknown>;
}

const plan = {
  slug: "qkit",
  kind: "kit" as const,
  monthlyCents: 1990,
  includedKits: ["qkit"],
  active: true,
  eventPass: null,
};

const from = {
  id: "s1",
  planSlug: "loopkit",
  interval: "month" as const,
  status: "active",
  currentPeriodStart: "2026-11-01T00:00:00Z",
  currentPeriodEnd: "2026-12-01T00:00:00Z",
  renewalAnchor: "2026-11-01T00:00:00Z",
  lockedPriceCents: 1490,
  includedKits: ["qkit"],
  source: "admin_manual",
  founder: false,
  founderUntil: null,
};

const pauseInput = {
  subscriptionId: "s1",
  startsOn: "2026-11-10",
  endsOn: "2026-11-20",
  reason: "away",
  createdBy: "admin",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.from.mockReset();
  mocks.createServiceClient.mockResolvedValue({
    from: mocks.from,
    rpc: mocks.rpc,
  });
});

describe("upgradeSubscription", () => {
  it("inserts the new plan on the same period, then closes the old row at once", async () => {
    const write = chain({ data: { id: "new" } });
    const close = chain({ data: [{ id: "s1" }] });
    mocks.from.mockReturnValueOnce(write).mockReturnValueOnce(close);
    const id = await upgradeSubscription({
      vendorId: "v1",
      from,
      plan,
      priceCents: 1990,
    });
    expect(id).toBe("new");
    expect(close.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: "canceled" }),
    );
    expect(write.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        plan_slug: "qkit",
        current_period_end: from.currentPeriodEnd,
        renewal_anchor: from.renewalAnchor,
        locked_price_cents: 1990,
        source: "admin_manual",
        scheduled_plan_slug: null,
      }),
    );
  });

  it("fails when the insert fails or the old row was already closed", async () => {
    mocks.from.mockReturnValueOnce(chain({ error: { message: "boom" } }));
    await expect(
      upgradeSubscription({ vendorId: "v1", from, plan, priceCents: 1 }),
    ).rejects.toThrow("upgrade subscription: boom");
    mocks.from
      .mockReturnValueOnce(chain({ data: { id: "new" } }))
      .mockReturnValueOnce(chain({ data: [] }));
    await expect(
      upgradeSubscription({ vendorId: "v1", from, plan, priceCents: 1 }),
    ).rejects.toThrow("already closed");
  });

  const input = { vendorId: "v1", from, plan, priceCents: 1 };
  const inserted = () => chain({ data: { id: "new" } });

  const lost = () => chain({ error: { message: "boom" } });
  const stillActive = () => chain({ data: { status: "active" } });

  it.each([
    ["errors and the old row is still active", [lost, stillActive], "boom"],
    ["finds it already closed", [() => chain({ data: [] })], "already closed"],
  ])(
    "takes the new row back when closing the old one %s",
    async (_, closing, message) => {
      const undo = chain({ data: [{ id: "new" }] });
      mocks.from.mockReturnValueOnce(inserted());
      for (const step of closing) mocks.from.mockReturnValueOnce(step());
      mocks.from.mockReturnValueOnce(undo);
      await expect(upgradeSubscription(input)).rejects.toThrow(message);
      expect(undo.update).toHaveBeenCalledWith(
        expect.objectContaining({ status: "canceled" }),
      );
      expect(undo.eq).toHaveBeenCalledWith("id", "new");
      expect(undo.eq).toHaveBeenCalledWith("vendor_id", "v1");
    },
  );

  it("keeps the upgrade when the close committed but its response was lost", async () => {
    const reread = chain({ data: { status: "canceled" } });
    mocks.from
      .mockReturnValueOnce(inserted())
      .mockReturnValueOnce(lost())
      .mockReturnValueOnce(reread);
    await expect(upgradeSubscription(input)).resolves.toBe("new");
    expect(reread.eq).toHaveBeenCalledWith("id", "s1");
    expect(reread.eq).toHaveBeenCalledWith("vendor_id", "v1");
    expect(mocks.from).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["the read errors", () => chain({ error: { message: "down" } })],
    ["the row is missing", () => chain({ data: null })],
    [
      "the read throws",
      () => {
        throw new Error("offline");
      },
    ],
  ])("leaves both rows and logs them when %s", async (_, reread) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.from
      .mockReturnValueOnce(inserted())
      .mockReturnValueOnce(lost())
      .mockImplementationOnce(reread);
    await expect(upgradeSubscription(input)).rejects.toThrow("boom");
    expect(mocks.from).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("state unknown"), {
      vendorId: "v1",
      oldId: "s1",
      newId: "new",
    });
    log.mockRestore();
  });

  it.each([
    ["errors", { error: { message: "down" } }],
    ["changes nothing", { data: [] }],
  ])("logs both rows when the undo %s", async (_, result) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.from
      .mockReturnValueOnce(inserted())
      .mockReturnValueOnce(lost())
      .mockReturnValueOnce(stillActive())
      .mockReturnValueOnce(chain(result));
    await expect(upgradeSubscription(input)).rejects.toThrow("boom");
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("could not undo"),
      expect.objectContaining({ newId: "new", oldId: "s1" }),
    );
    log.mockRestore();
  });
});

describe("setScheduledPlan", () => {
  it("sets and clears the scheduled plan", async () => {
    const q = chain({ data: [{ id: "s1" }] });
    mocks.from.mockReturnValue(q);
    expect(await setScheduledPlan("v1", "s1", "loopkit")).toBe(true);
    expect(q.update).toHaveBeenCalledWith(
      expect.objectContaining({ scheduled_plan_slug: "loopkit" }),
    );
    mocks.from.mockReturnValue(chain({ data: [] }));
    expect(await setScheduledPlan("v1", "s1", null)).toBe(false);
    mocks.from.mockReturnValue(chain({ error: { message: "boom" } }));
    await expect(setScheduledPlan("v1", "s1", null)).rejects.toThrow(
      "schedule plan",
    );
  });
});

describe("pauseSubscription and endPause", () => {
  it("pauses through the rpc", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: "p1", error: null });
    expect(await pauseSubscription(pauseInput)).toBe("p1");
    expect(mocks.rpc).toHaveBeenCalledWith("pause_subscription", {
      p_subscription_id: "s1",
      p_starts_on: "2026-11-10",
      p_ends_on: "2026-11-20",
      p_reason: "away",
      p_created_by: "admin",
    });
  });

  it("maps known database failures to a PauseError kind", async () => {
    for (const [message, kind] of [
      ["pause cap of 92 days in 365 reached", "cap"],
      ["pause overlaps an existing pause", "overlap"],
      ["pause cannot start in the past", "past"],
      ["subscription is not active", "inactive"],
      ["subscription is no longer active", "inactive"],
      ["pause cannot start after the paid period ends", "late"],
    ] as const) {
      mocks.rpc.mockResolvedValueOnce({ data: null, error: { message } });
      await expect(pauseSubscription(pauseInput)).rejects.toMatchObject({
        kind,
      });
    }
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    await expect(pauseSubscription(pauseInput)).rejects.toThrow(
      "pause subscription: boom",
    );
  });

  it("ends a pause and maps the already-ended failure", async () => {
    mocks.rpc.mockResolvedValueOnce({ error: null });
    await endPause("p1", "2026-11-12");
    expect(mocks.rpc).toHaveBeenCalledWith("end_pause", {
      p_pause_id: "p1",
      p_today: "2026-11-12",
    });
    mocks.rpc.mockResolvedValueOnce({
      error: { message: "pause already ended" },
    });
    await expect(endPause("p1", "2026-11-12")).rejects.toBeInstanceOf(
      PauseError,
    );
  });
});
