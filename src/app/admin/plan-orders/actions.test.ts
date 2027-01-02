import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireMerqoTeam: vi.fn(),
  insertAudit: vi.fn(),
  reconcileOrder: vi.fn(),
  confirmAndGrantOrder: vi.fn(),
  cancelOrder: vi.fn(),
  rejectOrder: vi.fn(),
  closeAsRefunded: vi.fn(),
  getOrder: vi.fn(),
  isStuckGrant: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: m.requireMerqoTeam }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({ from: () => ({ insert: m.insertAudit }) }),
}));
vi.mock("@/lib/plan-orders/service", () => ({
  reconcileOrder: m.reconcileOrder,
  confirmAndGrantOrder: m.confirmAndGrantOrder,
  cancelOrder: m.cancelOrder,
  rejectOrder: m.rejectOrder,
  isStuckGrant: m.isStuckGrant,
}));
vi.mock("@/lib/plan-orders/close", () => ({
  closeAsRefunded: m.closeAsRefunded,
}));
vi.mock("@/lib/plan-orders/store", () => ({ getOrder: m.getOrder }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));

import {
  cancelPlanOrderAction,
  checkPlanOrderAction,
  closeRefundedPlanOrderAction,
  confirmPlanOrderAction,
  rejectPlanOrderAction,
  retryPlanOrderGrantAction,
} from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";
const WHY = "Vendor asked for it";
const ACTOR = { actor: { by: "admin", adminId: "admin-1" } };

// Every row appended to the audit log, in order.
const rows = () =>
  m.insertAudit.mock.calls.map(
    ([row]) =>
      row as {
        action: string;
        target_id: string;
        detail: Record<string, unknown>;
      },
  );
const outcomes = () => rows().map((r) => r.detail.outcome);
const auditDown = () =>
  m.insertAudit.mockResolvedValue({ error: { message: "down" } });

// Each action, with the service it must not reach unless it is allowed to run.
const ACTIONS = [
  {
    name: "check",
    capability: "merqo.plan-order.check",
    run: () => checkPlanOrderAction({ id: ID }),
    bad: () => checkPlanOrderAction({ id: "nope" }),
    service: m.reconcileOrder,
  },
  {
    name: "confirm",
    capability: "merqo.plan-order.confirm",
    run: () => confirmPlanOrderAction({ id: ID }),
    bad: () => confirmPlanOrderAction({ id: "nope" }),
    service: m.confirmAndGrantOrder,
  },
  {
    name: "retry",
    capability: "merqo.plan-order.retry-grant",
    run: () => retryPlanOrderGrantAction({ id: ID }),
    bad: () => retryPlanOrderGrantAction({ id: "nope" }),
    service: m.reconcileOrder,
  },
  {
    name: "cancel",
    capability: "merqo.plan-order.cancel",
    run: () => cancelPlanOrderAction({ id: ID, reason: WHY }),
    bad: () => cancelPlanOrderAction({ id: "nope", reason: WHY }),
    service: m.cancelOrder,
  },
  {
    name: "reject",
    capability: "merqo.plan-order.reject",
    run: () => rejectPlanOrderAction({ id: ID, reason: WHY }),
    bad: () => rejectPlanOrderAction({ id: "nope", reason: WHY }),
    service: m.rejectOrder,
  },
  {
    name: "close",
    capability: "merqo.plan-order.close-refunded",
    run: () => closeRefundedPlanOrderAction({ id: ID, reason: WHY }),
    bad: () => closeRefundedPlanOrderAction({ id: "nope", reason: WHY }),
    service: m.closeAsRefunded,
  },
];
const STRICT = ACTIONS.filter((a) => a.name !== "check");

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("PLAN_ORDERS_ENABLED", "true");
  m.requireMerqoTeam.mockResolvedValue({ user: { id: "admin-1" } });
  m.insertAudit.mockResolvedValue({ error: null });
  m.reconcileOrder.mockResolvedValue("granted");
  m.getOrder.mockResolvedValue({ status: "granted", grantRef: "sub-1" });
  m.confirmAndGrantOrder.mockResolvedValue("granted");
  m.cancelOrder.mockResolvedValue(true);
  m.rejectOrder.mockResolvedValue("rejected");
  m.isStuckGrant.mockReturnValue(true);
  m.closeAsRefunded.mockResolvedValue("closed");
});

describe.each(ACTIONS)("$name action", ({ capability, run, bad, service }) => {
  it("refuses a non-team caller before any write", async () => {
    m.requireMerqoTeam.mockRejectedValue(new Error("redirect"));
    await expect(run()).rejects.toThrow();
    expect(service).not.toHaveBeenCalled();
    expect(m.insertAudit).not.toHaveBeenCalled();
  });

  it("does nothing with the flag off", async () => {
    vi.stubEnv("PLAN_ORDERS_ENABLED", "false");
    expect((await run()).success).toBe(false);
    expect(service).not.toHaveBeenCalled();
    expect(m.insertAudit).not.toHaveBeenCalled();
  });

  it("rejects a malformed id", async () => {
    expect((await bad()).success).toBe(false);
    expect(service).not.toHaveBeenCalled();
    expect(m.insertAudit).not.toHaveBeenCalled();
  });

  it("succeeds and records it against the order", async () => {
    expect(await run()).toEqual({ success: true });
    expect(service).toHaveBeenCalled();
    expect(rows().every((r) => r.action === capability)).toBe(true);
    expect(rows().every((r) => r.target_id === ID)).toBe(true);
    expect(rows().at(-1)?.detail.outcome).not.toBe("failed");
    expect(m.revalidatePath).toHaveBeenCalledWith("/admin/plan-orders");
  });

  it("reports a thrown error and never records it as completed", async () => {
    service.mockRejectedValue(new Error("down"));
    expect((await run()).success).toBe(false);
    expect(outcomes()).not.toContain("completed");
  });

  it("stays successful when the refresh throws after the write", async () => {
    m.revalidatePath.mockImplementationOnce(() => {
      throw new Error("cache");
    });
    expect(await run()).toEqual({ success: true });
    expect(outcomes()).not.toContain("failed");
  });
});

describe.each(STRICT)("$name audit", ({ run, service }) => {
  it("saves a started row first, then the result", async () => {
    await run();
    expect(outcomes().at(0)).toBe("started");
    expect(outcomes().at(-1)).toBe("completed");
    expect(m.insertAudit.mock.invocationCallOrder[0]).toBeLessThan(
      service.mock.invocationCallOrder[0],
    );
  });

  it("never calls the service when the started row cannot be saved", async () => {
    auditDown();
    expect((await run()).success).toBe(false);
    expect(service).not.toHaveBeenCalled();
  });
});

describe("checkPlanOrderAction", () => {
  it("writes an outcome row and then the runner row", async () => {
    await checkPlanOrderAction({ id: ID });
    expect(m.reconcileOrder).toHaveBeenCalledWith(ID, ACTOR);
    expect(rows().map((r) => r.detail)).toEqual([
      { outcome: "granted", status: "granted", grant_ref: "sub-1" },
      {},
    ]);
  });

  it("does not record a mismatch as a completed check", async () => {
    m.reconcileOrder.mockResolvedValue("mismatch");
    expect(await checkPlanOrderAction({ id: ID })).toEqual({ success: true });
    expect(rows().map((r) => r.detail.outcome)).toEqual(["mismatch"]);
  });

  it("stays successful when the order cannot be read back", async () => {
    m.getOrder.mockRejectedValue(new Error("down"));
    expect(await checkPlanOrderAction({ id: ID })).toEqual({ success: true });
    expect(rows()[0].detail).toMatchObject({ status: null, grant_ref: null });
  });
});

describe("confirmPlanOrderAction", () => {
  type Opts = { onConfirmed: () => Promise<void> };
  const confirmThen = (after: () => Promise<string>) =>
    m.confirmAndGrantOrder.mockImplementation(
      async (_id: string, opts: Opts) => {
        await opts.onConfirmed();
        return after();
      },
    );

  it("acts as the admin and keeps the outcome and grant reference", async () => {
    await confirmPlanOrderAction({ id: ID });
    expect(m.confirmAndGrantOrder).toHaveBeenCalledWith(
      ID,
      expect.objectContaining(ACTOR),
    );
    expect(rows().map((r) => r.detail)).toContainEqual({
      outcome: "granted",
      status: "granted",
      grant_ref: "sub-1",
    });
  });

  it("keeps the confirmation when the grant then throws", async () => {
    confirmThen(() => Promise.reject(new Error("reconcile failed")));
    expect((await confirmPlanOrderAction({ id: ID })).success).toBe(false);
    expect(outcomes()).toEqual(["started", "confirmed_in_paykit", "failed"]);
  });

  it("carries on when the confirmation row cannot be saved", async () => {
    const after = vi.fn().mockResolvedValue("granted");
    confirmThen(after);
    m.insertAudit
      .mockResolvedValueOnce({ error: null })
      .mockRejectedValueOnce(new Error("down"));
    expect(await confirmPlanOrderAction({ id: ID })).toEqual({ success: true });
    expect(after).toHaveBeenCalled();
  });

  it.each([
    ["not_confirmable", /marked as paid/],
    ["already_confirmed", /Check payment/],
    ["paykit_not_found", /no record/],
    ["closing", /being closed as refunded/],
    ["cancelled", /no plan was started/],
  ])("explains a %s refusal and records it failed", async (outcome, text) => {
    m.confirmAndGrantOrder.mockResolvedValue(outcome);
    const res = await confirmPlanOrderAction({ id: ID });
    expect(res.success === false && res.error).toMatch(text);
    expect(outcomes()).not.toContain("completed");
    expect(outcomes().at(-1)).toBe("failed");
  });

  it.each(["paykit_not_found", "cancelled"])("logs %s", async (outcome) => {
    m.confirmAndGrantOrder.mockResolvedValue(outcome);
    await confirmPlanOrderAction({ id: ID });
    expect(outcomes()).toContain(outcome);
  });

  it("records a mismatch as failed while the page shows the problem", async () => {
    m.confirmAndGrantOrder.mockResolvedValue("mismatch");
    expect(await confirmPlanOrderAction({ id: ID })).toEqual({ success: true });
    expect(outcomes()).toEqual(["started", "mismatch", "failed"]);
  });
});

it.each([
  ["not_rejectable", /marked as paid/],
  ["confirmed", /Check payment/],
  ["paid_after_cancel", /No plan was started/],
])("explains a %s reject outcome and records it", async (outcome, text) => {
  m.rejectOrder.mockResolvedValue(outcome);
  const res = await rejectPlanOrderAction({ id: ID, reason: WHY });
  expect(res.success === false && res.error).toMatch(text);
  expect(outcomes()).toEqual(["started", outcome, "failed"]);
});

describe("retryPlanOrderGrantAction", () => {
  it("keeps the outcome and grant reference", async () => {
    await retryPlanOrderGrantAction({ id: ID });
    expect(m.reconcileOrder).toHaveBeenCalledWith(ID, ACTOR);
    expect(rows().map((r) => r.detail)).toContainEqual({
      outcome: "granted",
      status: "granted",
      grant_ref: "sub-1",
    });
  });

  it("refuses while the claim is inside the stale window", async () => {
    m.isStuckGrant.mockReturnValue(false);
    const res = await retryPlanOrderGrantAction({ id: ID });
    expect(res.success === false && res.error).toMatch(/still in progress/);
    expect(m.reconcileOrder).not.toHaveBeenCalled();
    expect(m.insertAudit).not.toHaveBeenCalled();
  });

  it("reports an unreadable order without writing", async () => {
    m.getOrder.mockRejectedValue(new Error("down"));
    expect((await retryPlanOrderGrantAction({ id: ID })).success).toBe(false);
    expect(m.reconcileOrder).not.toHaveBeenCalled();
    expect(m.insertAudit).not.toHaveBeenCalled();
  });

  it("says so when nothing was granted and records it failed", async () => {
    m.reconcileOrder.mockResolvedValue("unchanged");
    const res = await retryPlanOrderGrantAction({ id: ID });
    expect(res.success === false && res.error).toMatch(/Nothing was granted/);
    expect(outcomes()).toEqual(["started", "unchanged", "failed"]);
  });

  it("warns to check the vendor's plan after a mismatch", async () => {
    m.reconcileOrder.mockResolvedValue("mismatch");
    const res = await retryPlanOrderGrantAction({ id: ID });
    expect(res.success === false && res.error).toMatch(
      /check the vendor's plan before refunding/i,
    );
    expect(res.success === false && res.error).not.toMatch(/Nothing was/);
    expect(outcomes()).toEqual(["started", "mismatch", "failed"]);
  });
});

describe.each([
  ["cancelPlanOrderAction", cancelPlanOrderAction, m.cancelOrder],
  [
    "closeRefundedPlanOrderAction",
    closeRefundedPlanOrderAction,
    m.closeAsRefunded,
  ],
])("%s reason", (_name, action, service) => {
  it.each([undefined, "", "   "])("is required (%j)", async (reason) => {
    expect((await action({ id: ID, reason })).success).toBe(false);
    expect(service).not.toHaveBeenCalled();
    expect(m.insertAudit).not.toHaveBeenCalled();
  });

  it("is saved on both rows", async () => {
    await action({ id: ID, reason: WHY });
    expect(rows().map((r) => r.detail.reason)).toEqual([WHY, WHY]);
  });
});

describe("cancelPlanOrderAction", () => {
  it("refuses an order that can no longer be cancelled", async () => {
    m.cancelOrder.mockResolvedValue(false);
    const res = await cancelPlanOrderAction({ id: ID, reason: WHY });
    expect(res.success === false && res.error).toMatch(
      /no longer be cancelled/,
    );
    expect(outcomes()).toEqual(["started", "failed"]);
  });
});

describe("closeRefundedPlanOrderAction", () => {
  const close = () => closeRefundedPlanOrderAction({ id: ID, reason: WHY });

  it("closes as the admin", async () => {
    await close();
    expect(m.closeAsRefunded).toHaveBeenCalledWith(ID, {
      by: "admin",
      adminId: "admin-1",
    });
  });

  it.each([
    ["not_closable", /confirmed order/],
    ["in_progress", /still in progress/],
    ["delivered", /already has/],
    ["unfinished", /not closed yet.*will not be granted/],
  ])("explains a %s refusal and refreshes", async (outcome, message) => {
    m.closeAsRefunded.mockResolvedValue(outcome);
    const res = await close();
    expect(res.success === false && res.error).toMatch(message);
    expect(outcomes()).toEqual(["started", outcome, "failed"]);
    expect(m.revalidatePath).toHaveBeenCalledWith("/admin/plan-orders");
  });

  it("says the order is not closed when closing throws", async () => {
    m.closeAsRefunded.mockRejectedValue(new Error("down"));
    const res = await close();
    expect(res.success === false && res.error).toMatch(
      /NOT closed.*may still be granted.*again now/,
    );
    expect(outcomes()).toEqual(["started", "failed"]);
  });
});
