import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireMerqoTeam: vi.fn(),
  recordAudit: vi.fn(),
  insertAudit: vi.fn(),
  revalidatePath: vi.fn(),
  loadPlanCatalog: vi.fn(),
  findVendorId: vi.fn(),
  grantSubscription: vi.fn(),
  cancelSubscription: vi.fn(),
  endSubscriptionNow: vi.fn(),
  loadFounderPricing: vi.fn(),
  loadVendorSubscriptions: vi.fn(),
  mintEventPass: vi.fn(),
  cancelEventPass: vi.fn(),
  loadVendorEventPasses: vi.fn(),
  settleEventPass: vi.fn(),
  getEventPassUsage: vi.fn(),
  eventPassExists: vi.fn(),
  syncVendorEntitlements: vi.fn(),
  closeRequest: vi.fn(),
  getPendingRequest: vi.fn(),
}));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: mocks.requireMerqoTeam }));
vi.mock("@/lib/admin", () => ({ recordAudit: mocks.recordAudit }));
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () =>
    Promise.resolve({ from: () => ({ insert: mocks.insertAudit }) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/pricing/catalog", () => ({
  loadPlanCatalog: mocks.loadPlanCatalog,
}));
vi.mock("@/lib/entitlements/store", () => {
  class FounderCapError extends Error {}
  class FounderClosedError extends Error {}
  return {
    FounderCapError,
    FounderClosedError,
    findVendorId: mocks.findVendorId,
    grantSubscription: mocks.grantSubscription,
    cancelSubscription: mocks.cancelSubscription,
    endSubscriptionNow: mocks.endSubscriptionNow,
    loadVendorSubscriptions: mocks.loadVendorSubscriptions,
    mintEventPass: mocks.mintEventPass,
    cancelEventPass: mocks.cancelEventPass,
    loadVendorEventPasses: mocks.loadVendorEventPasses,
    settleEventPass: mocks.settleEventPass,
  };
});
vi.mock("@/lib/plan-orders/store", () => ({
  eventPassExists: mocks.eventPassExists,
}));
vi.mock("@/lib/entitlements/founder-pricing", () => ({
  loadFounderPricing: mocks.loadFounderPricing,
}));
vi.mock("@/lib/event-pass-usage-client", () => ({
  getEventPassUsage: mocks.getEventPassUsage,
}));
vi.mock("@/lib/entitlements/push", () => ({
  syncVendorEntitlements: mocks.syncVendorEntitlements,
}));
vi.mock("@/lib/subscription-requests", () => ({
  closeRequest: mocks.closeRequest,
  getPendingRequest: mocks.getPendingRequest,
}));

import { FounderCapError, FounderClosedError } from "@/lib/entitlements/store";
import {
  cancelEventPassAction,
  cancelSubscriptionAction,
  grantSubscriptionAction,
  mintEventPassAction,
  refundEndSubscriptionAction,
  repushEntitlementsAction,
  settleEventPassAction,
} from "./subscription-actions";

const UUID = "11111111-1111-4111-8111-111111111111";
const REQ = "22222222-2222-4222-8222-222222222222";
const plan = (
  slug: string,
  kind: string,
  active = true,
  eventPass: unknown = null,
) => ({
  slug,
  kind,
  active,
  monthlyCents: 1990,
  founderMonthlyCents: 1490,
  includedKits: ["qkit", "printkit", "paykit"],
  eventPass,
});
// The runner's own rows. `recordAudit` holds the ones written beside them.
const auditRows = () =>
  mocks.insertAudit.mock.calls.map(
    ([row]) =>
      row as {
        action: string;
        target_id: string | null;
        detail: Record<string, unknown>;
      },
  );
const outcomes = () => auditRows().map((r) => r.detail.outcome);
const auditDown = () =>
  mocks.insertAudit.mockResolvedValue({ error: { message: "down" } });
const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});
const NOT_RECORDED =
  "Could not record this action, so it was not run. Try again.";
const openSub = { id: UUID, status: "active" };
const grant = {
  email: "Vendor@Business.sg",
  planSlug: "qkit",
  interval: "month" as const,
  periodStart: "2026-11-02",
  renewalAnchor: "2026-11-02",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireMerqoTeam.mockResolvedValue({ user: { id: "admin-1" } });
  mocks.insertAudit.mockResolvedValue({ error: null });
  mocks.revalidatePath.mockReset();
  mocks.loadPlanCatalog.mockResolvedValue([
    plan("qkit", "kit"),
    plan("loopkit", "kit"),
    plan("paykit", "kit", false),
    plan("free", "free"),
    plan("event_pass", "event_pass", true, {
      priceCents: 1400,
      durationDays: 3,
    }),
  ]);
  mocks.findVendorId.mockResolvedValue("vendor-1");
  mocks.grantSubscription.mockResolvedValue("sub-1");
  mocks.cancelSubscription.mockResolvedValue(true);
  mocks.endSubscriptionNow.mockResolvedValue(true);
  mocks.loadFounderPricing.mockResolvedValue(null);
  mocks.loadVendorSubscriptions.mockResolvedValue([]);
  mocks.mintEventPass.mockResolvedValue("pass-1");
  mocks.cancelEventPass.mockResolvedValue(true);
  mocks.eventPassExists.mockResolvedValue(false);
  mocks.syncVendorEntitlements.mockResolvedValue([]);
  mocks.getPendingRequest.mockResolvedValue({ id: REQ });
  mocks.closeRequest.mockResolvedValue(true);
});

describe("grantSubscriptionAction", () => {
  it("grants, audits, pushes and revalidates", async () => {
    expect(await grantSubscriptionAction(grant)).toEqual({ success: true });
    expect(mocks.grantSubscription).toHaveBeenCalledWith(
      expect.objectContaining({
        vendorId: "vendor-1",
        priceCents: 1990,
        periodStart: new Date("2026-11-02T00:00:00.000Z"),
      }),
    );
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(auditRows()[0]).toMatchObject({
      action: "merqo.subscription.grant",
      target_id: "vendor-1",
      detail: {
        email: "vendor@business.sg",
        plan: "qkit",
        interval: "month",
        price_cents: 1990,
        starts_on: "2026-11-02",
        founder: false,
        scheduled_change_applied: false,
      },
    });
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledWith({
      id: "vendor-1",
      email: "vendor@business.sg",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/requests");
    expect(mocks.closeRequest).not.toHaveBeenCalled();
  });

  it("replaces the vendor's other active plans by default and audits both", async () => {
    mocks.loadVendorSubscriptions.mockResolvedValue([
      { id: "sub-1", status: "active" },
      { id: "old-1", status: "active" },
      { id: "old-2", status: "canceled" },
    ]);
    await grantSubscriptionAction(grant);
    expect(mocks.endSubscriptionNow).toHaveBeenCalledTimes(1);
    expect(mocks.endSubscriptionNow).toHaveBeenCalledWith("vendor-1", "old-1");
    expect(mocks.cancelSubscription).not.toHaveBeenCalled();
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      "admin-1",
      "merqo.subscription.cancel",
      "old-1",
      { email: "vendor@business.sg", replaced_by: "sub-1" },
    );
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledTimes(1);
  });

  it("warns that the old plan is still open when closing it fails", async () => {
    const log = quiet();
    mocks.loadVendorSubscriptions.mockResolvedValue([
      { id: "old-1", status: "active" },
    ]);
    mocks.endSubscriptionNow.mockRejectedValue(new Error("db down"));
    expect(await grantSubscriptionAction(grant)).toEqual({
      success: true,
      warning:
        "Plan saved, but the old plan was not cancelled. Cancel it from the list.",
    });
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      "admin-1",
      "merqo.subscription.grant",
      "vendor-1",
      {
        email: "vendor@business.sg",
        subscription_id: "sub-1",
        old_plan_still_open: true,
      },
    );
    expect(log).toHaveBeenCalledWith(
      expect.any(String),
      { vendorId: "vendor-1", subscriptionId: "sub-1" },
      expect.any(Error),
    );
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/requests");
  });

  it("says the old plan could not be confirmed when the list cannot be read", async () => {
    const log = quiet();
    mocks.loadVendorSubscriptions.mockRejectedValue(new Error("db down"));
    expect(await grantSubscriptionAction(grant)).toEqual({
      success: true,
      warning:
        "Plan saved, but we could not confirm whether an old plan is still open. Check the list and cancel it if so.",
    });
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      "admin-1",
      "merqo.subscription.grant",
      "vendor-1",
      {
        email: "vendor@business.sg",
        subscription_id: "sub-1",
        old_plan_unconfirmed: true,
      },
    );
    expect(log).toHaveBeenCalledWith(
      expect.any(String),
      { vendorId: "vendor-1", subscriptionId: "sub-1" },
      expect.any(Error),
    );
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledTimes(1);
  });

  it("warns about nothing when there is no old plan", async () => {
    mocks.loadVendorSubscriptions.mockResolvedValue([
      { id: "sub-1", status: "active" },
    ]);
    expect(await grantSubscriptionAction(grant)).toEqual({ success: true });
    expect(mocks.endSubscriptionNow).not.toHaveBeenCalled();
    expect(mocks.recordAudit).not.toHaveBeenCalled();
  });

  it.each([
    ["the request lookup", () => mocks.getPendingRequest],
    ["the request close", () => mocks.closeRequest],
    ["the entitlement push", () => mocks.syncVendorEntitlements],
  ])("stays a success when %s fails after the save", async (_, failing) => {
    const log = quiet();
    failing().mockRejectedValue(new Error("down"));
    expect(await grantSubscriptionAction({ ...grant, requestId: REQ })).toEqual(
      { success: true },
    );
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(log).toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/requests");
  });

  it("stays a success when the page refresh fails after the save", async () => {
    quiet();
    mocks.revalidatePath.mockImplementation(() => {
      throw new Error("no cache");
    });
    expect(await grantSubscriptionAction(grant)).toEqual({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
  });

  it("refuses without the team check, before any lookup", async () => {
    mocks.requireMerqoTeam.mockRejectedValue(new Error("not team"));
    await expect(grantSubscriptionAction(grant)).rejects.toThrow("not team");
    expect(mocks.findVendorId).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("changes nothing when the audit row cannot be saved first", async () => {
    quiet();
    auditDown();
    expect(await grantSubscriptionAction(grant)).toEqual({
      success: false,
      error: NOT_RECORDED,
    });
    expect(mocks.grantSubscription).not.toHaveBeenCalled();
  });

  it("keeps the other active plans when replace is switched off", async () => {
    mocks.loadVendorSubscriptions.mockResolvedValue([
      { id: "old-1", status: "active" },
    ]);
    await grantSubscriptionAction({ ...grant, replaceCurrent: false });
    expect(mocks.endSubscriptionNow).not.toHaveBeenCalled();
  });

  it("does not audit a replaced plan that was already closed", async () => {
    mocks.loadVendorSubscriptions.mockResolvedValue([
      { id: "old-1", status: "active" },
    ]);
    mocks.endSubscriptionNow.mockResolvedValue(false);
    await grantSubscriptionAction(grant);
    expect(mocks.recordAudit).not.toHaveBeenCalled();
  });

  it("applies a scheduled downgrade at the catalog price and replaces the old row", async () => {
    mocks.loadVendorSubscriptions.mockResolvedValue([
      {
        id: "old-1",
        status: "active",
        planSlug: "qkit",
        scheduledPlanSlug: "loopkit",
      },
    ]);
    await grantSubscriptionAction({ ...grant, replaceCurrent: false });
    expect(mocks.grantSubscription).toHaveBeenCalledWith(
      expect.objectContaining({
        plan: expect.objectContaining({ slug: "loopkit" }),
        priceCents: 1990,
      }),
    );
    expect(mocks.endSubscriptionNow).toHaveBeenCalledWith("vendor-1", "old-1");
    expect(mocks.cancelSubscription).not.toHaveBeenCalled();
    expect(auditRows()[0].detail).toMatchObject({
      plan: "loopkit",
      scheduled_change_applied: true,
    });
  });

  it("ignores a scheduled plan that has since gone off sale", async () => {
    mocks.loadVendorSubscriptions.mockResolvedValue([
      {
        id: "old-1",
        status: "active",
        planSlug: "qkit",
        scheduledPlanSlug: "paykit",
      },
    ]);
    await grantSubscriptionAction({ ...grant, replaceCurrent: false });
    expect(mocks.grantSubscription).toHaveBeenCalledWith(
      expect.objectContaining({
        plan: expect.objectContaining({ slug: "qkit" }),
      }),
    );
    expect(mocks.endSubscriptionNow).not.toHaveBeenCalled();
  });

  it("resolves the request it answers", async () => {
    await grantSubscriptionAction({ ...grant, requestId: REQ });
    expect(mocks.closeRequest).toHaveBeenCalledWith(REQ, "resolved", "admin-1");
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      "admin-1",
      "merqo.subscription-request.resolve",
      REQ,
      { email: "vendor@business.sg", subscription_id: "sub-1" },
    );
  });

  it("leaves a request alone when it is not pending for this vendor", async () => {
    mocks.getPendingRequest.mockResolvedValue(null);
    await grantSubscriptionAction({ ...grant, requestId: REQ });
    expect(mocks.closeRequest).not.toHaveBeenCalled();
  });

  it("does not audit a resolve when someone else closed the request first", async () => {
    mocks.closeRequest.mockResolvedValue(false);
    await grantSubscriptionAction({ ...grant, requestId: REQ });
    expect(mocks.recordAudit).not.toHaveBeenCalled();
  });

  it("rejects bad input before any lookup", async () => {
    const res = await grantSubscriptionAction({
      ...grant,
      periodStart: "soon",
    });
    expect(res.success).toBe(false);
    expect(mocks.loadPlanCatalog).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("refuses plans that are inactive, unknown, free or not a subscription", async () => {
    for (const planSlug of ["paykit", "ghost", "free", "event_pass"]) {
      expect(await grantSubscriptionAction({ ...grant, planSlug })).toEqual({
        success: false,
        error: "That plan is not on sale.",
      });
    }
    expect(mocks.grantSubscription).not.toHaveBeenCalled();
  });

  it("asks for a sign-in when the vendor has no Merqo account", async () => {
    mocks.findVendorId.mockResolvedValue(null);
    const res = await grantSubscriptionAction(grant);
    expect(res).toMatchObject({ success: false });
    expect(mocks.grantSubscription).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("quotes monthly and yearly prices from the catalog", async () => {
    await grantSubscriptionAction(grant);
    expect(mocks.grantSubscription).toHaveBeenLastCalledWith(
      expect.objectContaining({ priceCents: 1990, founder: false }),
    );
    await grantSubscriptionAction({ ...grant, interval: "year" });
    expect(mocks.grantSubscription).toHaveBeenLastCalledWith(
      expect.objectContaining({ priceCents: 19900, founder: false }),
    );
  });

  it("quotes the founder price when the offer is open for this vendor", async () => {
    mocks.loadFounderPricing.mockResolvedValue("new");
    await grantSubscriptionAction(grant);
    expect(mocks.grantSubscription).toHaveBeenLastCalledWith(
      expect.objectContaining({ priceCents: 1490, founder: true }),
    );
    await grantSubscriptionAction({ ...grant, interval: "year" });
    expect(mocks.grantSubscription).toHaveBeenLastCalledWith(
      expect.objectContaining({ priceCents: 14900, founder: true }),
    );
  });

  it("falls back to the catalog price when founders are closed or full", async () => {
    mocks.loadFounderPricing.mockResolvedValue(null);
    await grantSubscriptionAction(grant);
    expect(mocks.grantSubscription).toHaveBeenLastCalledWith(
      expect.objectContaining({ priceCents: 1990, founder: false }),
    );
  });

  it("ignores a tampered client price", async () => {
    await grantSubscriptionAction({ ...grant, priceCents: 1 } as never);
    expect(mocks.grantSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ priceCents: 1990, founder: false }),
    );
    expect(auditRows()[0].detail).toMatchObject({
      price_cents: 1990,
      founder: false,
    });
  });

  it("rejects forcing founder on when founder pricing does not apply", async () => {
    expect(
      await grantSubscriptionAction({ ...grant, founder: true }),
    ).toMatchObject({ success: false });
    expect(mocks.grantSubscription).not.toHaveBeenCalled();
  });

  it("lets the admin opt out of founder pricing even when it applies", async () => {
    mocks.loadFounderPricing.mockResolvedValue("new");
    await grantSubscriptionAction({ ...grant, founder: false });
    expect(mocks.grantSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ priceCents: 1990, founder: false }),
    );
  });

  it("tells the store to clear founder when granting without it", async () => {
    await grantSubscriptionAction(grant);
    expect(mocks.grantSubscription).toHaveBeenLastCalledWith(
      expect.objectContaining({ clearFounder: true }),
    );
    mocks.loadFounderPricing.mockResolvedValue("renewal");
    await grantSubscriptionAction(grant);
    expect(mocks.grantSubscription).toHaveBeenLastCalledWith(
      expect.objectContaining({ clearFounder: false, founder: true }),
    );
  });

  it("allows an explicit founder grant monthly or yearly when it applies", async () => {
    mocks.loadFounderPricing.mockResolvedValue("new");
    await grantSubscriptionAction({ ...grant, founder: true });
    expect(mocks.grantSubscription).toHaveBeenLastCalledWith(
      expect.objectContaining({ priceCents: 1490, founder: true }),
    );
  });

  it("renews a founder's own plan at the founder price and keeps the flag", async () => {
    mocks.loadFounderPricing.mockResolvedValue("renewal");
    await grantSubscriptionAction({ ...grant, interval: "year" });
    expect(mocks.grantSubscription).toHaveBeenCalledWith(
      expect.objectContaining({ priceCents: 14900, founder: true }),
    );
  });

  it("explains a full founder cap", async () => {
    mocks.grantSubscription.mockRejectedValue(new FounderCapError());
    expect(await grantSubscriptionAction(grant)).toEqual({
      success: false,
      error: "All 20 founder slots are taken.",
    });
    expect(outcomes()).toEqual(["started", "failed"]);
  });

  it("explains a closed founder offer", async () => {
    mocks.grantSubscription.mockRejectedValue(new FounderClosedError());
    expect(await grantSubscriptionAction(grant)).toEqual({
      success: false,
      error: "The founder offer has closed.",
    });
  });

  it("returns a generic error on other failures", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.grantSubscription.mockRejectedValue(new Error("db down"));
    expect(await grantSubscriptionAction(grant)).toMatchObject({
      success: false,
    });
    expect(log).toHaveBeenCalled();
    expect(outcomes()).toEqual(["started", "failed"]);
  });
});

const reason = "asked by phone";
const target = { email: "vendor@business.sg", subscriptionId: UUID };

describe.each([
  {
    name: "cancelSubscriptionAction",
    action: cancelSubscriptionAction,
    capability: "merqo.subscription.cancel",
    write: mocks.cancelSubscription,
    other: mocks.endSubscriptionNow,
  },
  {
    name: "refundEndSubscriptionAction",
    action: refundEndSubscriptionAction,
    capability: "merqo.subscription.refund-end",
    write: mocks.endSubscriptionNow,
    other: mocks.cancelSubscription,
  },
])("$name", ({ action, capability, write, other }) => {
  beforeEach(() => {
    mocks.loadVendorSubscriptions.mockResolvedValue([openSub]);
  });

  const expectUntouched = () => {
    expect(write).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  };

  it("writes the reason down first, then ends the plan and pushes", async () => {
    mocks.insertAudit.mockImplementationOnce(() => {
      expect(write).not.toHaveBeenCalled();
      return Promise.resolve({ error: null });
    });
    expect(await action({ ...target, reason })).toEqual({ success: true });
    expect(write).toHaveBeenCalledWith("vendor-1", UUID);
    expect(other).not.toHaveBeenCalled();
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(auditRows()[0]).toMatchObject({
      action: capability,
      target_id: UUID,
      detail: { email: "vendor@business.sg", reason },
    });
    expect(mocks.syncVendorEntitlements).toHaveBeenCalled();
  });

  it("refuses without the team check, before any lookup", async () => {
    mocks.requireMerqoTeam.mockRejectedValue(new Error("not team"));
    await expect(action({ ...target, reason })).rejects.toThrow("not team");
    expect(mocks.findVendorId).not.toHaveBeenCalled();
    expectUntouched();
  });

  it("rejects bad input", async () => {
    expect(
      await action({ ...target, subscriptionId: "x", reason }),
    ).toMatchObject({ success: false });
    expect(mocks.findVendorId).not.toHaveBeenCalled();
    expectUntouched();
  });

  it.each([
    ["another vendor's", [{ id: REQ, status: "active" }]],
    ["a closed", [{ id: UUID, status: "canceled" }]],
  ])("refuses %s subscription without logging", async (_, subs) => {
    mocks.loadVendorSubscriptions.mockResolvedValue(subs);
    expect(await action({ ...target, reason })).toMatchObject({
      success: false,
      error: "That subscription is already closed.",
    });
    expectUntouched();
  });

  it("refuses an unknown vendor", async () => {
    mocks.findVendorId.mockResolvedValue(null);
    expect(await action({ ...target, reason })).toMatchObject({
      success: false,
    });
    expectUntouched();
  });

  it("returns a generic error when the lookup fails", async () => {
    quiet();
    mocks.loadVendorSubscriptions.mockRejectedValue(new Error("db down"));
    expect(await action({ ...target, reason })).toMatchObject({
      success: false,
    });
    expectUntouched();
  });

  it("needs a reason", async () => {
    expect(await action({ ...target, reason: "  " })).toEqual({
      success: false,
      error: "Enter a reason for this action.",
    });
    expectUntouched();
  });

  it("changes nothing when the audit row cannot be saved first", async () => {
    quiet();
    auditDown();
    expect(await action({ ...target, reason })).toEqual({
      success: false,
      error: NOT_RECORDED,
    });
    expect(write).not.toHaveBeenCalled();
  });

  it("logs a failed write as failed", async () => {
    quiet();
    write.mockRejectedValue(new Error("db down"));
    expect(await action({ ...target, reason })).toMatchObject({
      success: false,
    });
    expect(outcomes()).toEqual(["started", "failed"]);
  });

  it("reports a subscription closed in the meantime", async () => {
    write.mockResolvedValue(false);
    expect(await action({ ...target, reason })).toMatchObject({
      success: false,
    });
    expect(outcomes()).toEqual(["started", "failed"]);
    expect(mocks.syncVendorEntitlements).not.toHaveBeenCalled();
  });

  it("stays a success when the push and refresh fail after the write", async () => {
    quiet();
    mocks.syncVendorEntitlements.mockRejectedValue(new Error("down"));
    mocks.revalidatePath.mockImplementation(() => {
      throw new Error("no cache");
    });
    expect(await action({ ...target, reason })).toEqual({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
  });
});

describe("cancelSubscriptionAction and the open request", () => {
  beforeEach(() => {
    mocks.loadVendorSubscriptions.mockResolvedValue([openSub]);
  });

  it("resolves it and records that beside the cancel", async () => {
    await cancelSubscriptionAction({ ...target, reason, requestId: REQ });
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      "admin-1",
      "merqo.subscription-request.resolve",
      REQ,
      { email: "vendor@business.sg", subscription_id: UUID },
    );
  });

  it("stays a success when resolving it fails", async () => {
    quiet();
    mocks.closeRequest.mockRejectedValue(new Error("down"));
    expect(
      await cancelSubscriptionAction({ ...target, reason, requestId: REQ }),
    ).toEqual({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
  });
});

const passDay = { email: "v@x.com", startsAt: "2026-12-01" };

describe("mintEventPassAction", () => {
  it("mints a window from the plan terms, audited before the write", async () => {
    expect(await mintEventPassAction(passDay)).toEqual({ success: true });
    const [[input]] = mocks.mintEventPass.mock.calls;
    expect(input).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      vendorId: "vendor-1",
      startsAt: new Date("2026-11-30T16:00:00.000Z"),
      endsAt: new Date("2026-12-03T16:00:00.000Z"),
      prepaidCents: 1400,
      createdBy: "admin-1",
    });
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(auditRows()[0]).toMatchObject({
      action: "merqo.event-pass.mint",
      target_id: "vendor-1",
      detail: {
        email: "v@x.com",
        pass_id: input.id,
        starts_at: "2026-11-30T16:00:00.000Z",
        prepaid_cents: 1400,
      },
    });
    expect(mocks.insertAudit.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.mintEventPass.mock.invocationCallOrder[0],
    );
    expect(mocks.syncVendorEntitlements).toHaveBeenCalled();
    expect(mocks.recordAudit).not.toHaveBeenCalled();
  });

  it("honours an explicit prepaid amount", async () => {
    await mintEventPassAction({ ...passDay, prepaidCents: 2000 });
    expect(mocks.mintEventPass).toHaveBeenCalledWith(
      expect.objectContaining({ prepaidCents: 2000 }),
    );
  });

  it("refuses without the team check, before any lookup", async () => {
    mocks.requireMerqoTeam.mockRejectedValue(new Error("not team"));
    await expect(mintEventPassAction(passDay)).rejects.toThrow("not team");
    expect(mocks.findVendorId).not.toHaveBeenCalled();
    expect(mocks.mintEventPass).not.toHaveBeenCalled();
  });

  it("refuses passes not on sale, an unknown vendor and bad input, unlogged", async () => {
    mocks.loadPlanCatalog.mockResolvedValueOnce([
      plan("event_pass", "event_pass", false, null),
    ]);
    expect(await mintEventPassAction(passDay)).toEqual({
      success: false,
      error: "Event passes are not on sale.",
    });
    mocks.findVendorId.mockResolvedValueOnce(null);
    expect(await mintEventPassAction(passDay)).toEqual({
      success: false,
      error: "That vendor has no Merqo account yet. Ask them to sign in once.",
    });
    expect(
      await mintEventPassAction({ ...passDay, startsAt: "tomorrow" }),
    ).toEqual({ success: false, error: "Pick a start date." });
    expect(mocks.mintEventPass).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("does not mint when the audit row cannot be saved", async () => {
    quiet();
    auditDown();
    expect(await mintEventPassAction(passDay)).toEqual({
      success: false,
      error: NOT_RECORDED,
    });
    expect(mocks.mintEventPass).not.toHaveBeenCalled();
  });

  it("logs a failed write as failed, and a failed lookup not at all", async () => {
    const log = quiet();
    mocks.findVendorId.mockRejectedValueOnce(new Error("db down"));
    expect(await mintEventPassAction(passDay)).toMatchObject({
      success: false,
    });
    expect(mocks.insertAudit).not.toHaveBeenCalled();
    mocks.mintEventPass.mockRejectedValue(new Error("db down"));
    expect(await mintEventPassAction(passDay)).toEqual({
      success: false,
      error: "Could not save that. Try again.",
    });
    expect(outcomes()).toEqual(["started", "failed"]);
    expect(log).toHaveBeenCalled();
  });

  it("stays a success when the push and refresh fail after the write", async () => {
    quiet();
    mocks.syncVendorEntitlements.mockRejectedValue(new Error("down"));
    mocks.revalidatePath.mockImplementation(() => {
      throw new Error("no cache");
    });
    expect(await mintEventPassAction(passDay)).toEqual({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
  });
});

describe("mintEventPassAction when the insert throws", () => {
  beforeEach(() => {
    quiet();
    mocks.mintEventPass.mockRejectedValue(new Error("reply lost"));
  });

  it("succeeds and pushes when the pass was saved", async () => {
    mocks.eventPassExists.mockResolvedValue(true);
    expect(await mintEventPassAction(passDay)).toEqual({ success: true });
    expect(mocks.mintEventPass).toHaveBeenCalledTimes(1);
    expect(mocks.eventPassExists).toHaveBeenCalledWith(
      mocks.mintEventPass.mock.calls[0][0].id,
    );
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledTimes(1);
    expect(outcomes()).toEqual(["started", "completed"]);
  });

  it("says to try again when the pass was not saved", async () => {
    expect(await mintEventPassAction(passDay)).toEqual({
      success: false,
      error: "Could not save that. Try again.",
    });
    expect(mocks.mintEventPass).toHaveBeenCalledTimes(1);
    expect(mocks.syncVendorEntitlements).not.toHaveBeenCalled();
    expect(outcomes()).toEqual(["started", "failed"]);
  });

  it("warns against a second mint when the check fails too", async () => {
    mocks.eventPassExists.mockRejectedValue(new Error("db down"));
    expect(await mintEventPassAction(passDay)).toEqual({
      success: false,
      error:
        "The pass may have been created. Check the pass list before minting again.",
    });
    expect(mocks.mintEventPass).toHaveBeenCalledTimes(1);
    // The pass may exist, so the kits are re-sent what the records say.
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledWith({
      id: "vendor-1",
      email: "v@x.com",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/admin/vendors/vendor-1",
    );
    expect(console.error).toHaveBeenCalledTimes(2);
  });
});

const passInput = { email: "v@x.com", passId: UUID, reason: "Vendor asked" };
const CLOSED_PASS = {
  success: false,
  error: "That event pass is already closed.",
};
const endedPass = (over: Record<string, unknown> = {}) => ({
  id: UUID,
  startsAt: "2020-01-01T00:00:00.000Z",
  endsAt: "2020-01-03T00:00:00.000Z",
  prepaidCents: 1400,
  status: "active",
  ...over,
});

describe.each([
  [
    "cancelEventPassAction",
    cancelEventPassAction,
    mocks.cancelEventPass,
    "merqo.event-pass.cancel",
  ],
  [
    "settleEventPassAction",
    settleEventPassAction,
    mocks.settleEventPass,
    "merqo.event-pass.settle",
  ],
])("%s", (_name, action, write, capability) => {
  beforeEach(() => {
    mocks.loadVendorEventPasses.mockResolvedValue([endedPass()]);
    write.mockResolvedValue(true);
  });

  it("writes once the reason and audit row are saved", async () => {
    expect(await action(passInput)).toEqual({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
    expect(auditRows()[0]).toMatchObject({
      action: capability,
      target_id: UUID,
      detail: { email: "v@x.com", reason: "Vendor asked" },
    });
    expect(mocks.insertAudit.mock.invocationCallOrder[0]).toBeLessThan(
      write.mock.invocationCallOrder[0],
    );
    expect(mocks.recordAudit).not.toHaveBeenCalled();
  });

  it("refuses without the team check, before any lookup", async () => {
    mocks.requireMerqoTeam.mockRejectedValue(new Error("not team"));
    await expect(action(passInput)).rejects.toThrow("not team");
    expect(mocks.findVendorId).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it("requires a reason", async () => {
    expect(await action({ ...passInput, reason: "  " })).toEqual({
      success: false,
      error: "Enter a reason for this action.",
    });
    expect(write).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("refuses bad input, unknown and closed passes without logging", async () => {
    expect(await action({ ...passInput, passId: "x" })).toEqual({
      success: false,
      error: "Pick an event pass.",
    });
    mocks.loadVendorEventPasses.mockResolvedValue([
      endedPass({ status: "settled" }),
    ]);
    expect(await action(passInput)).toEqual(CLOSED_PASS);
    mocks.loadVendorEventPasses.mockResolvedValue([
      endedPass({ status: "cancelled" }),
    ]);
    expect(await action(passInput)).toEqual(CLOSED_PASS);
    expect(write).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("does not write when the audit row cannot be saved", async () => {
    quiet();
    auditDown();
    expect(await action(passInput)).toEqual({
      success: false,
      error: NOT_RECORDED,
    });
    expect(write).not.toHaveBeenCalled();
  });

  it("logs a pass closed in the meantime as failed", async () => {
    write.mockResolvedValue(false);
    expect(await action(passInput)).toEqual(CLOSED_PASS);
    expect(outcomes()).toEqual(["started", "failed"]);
    expect(mocks.syncVendorEntitlements).not.toHaveBeenCalled();
  });

  it("logs a failed write as failed, and a failed lookup not at all", async () => {
    const log = quiet();
    mocks.findVendorId.mockRejectedValueOnce(new Error("db down"));
    expect(await action(passInput)).toMatchObject({ success: false });
    expect(mocks.insertAudit).not.toHaveBeenCalled();
    write.mockRejectedValue(new Error("db down"));
    expect(await action(passInput)).toEqual({
      success: false,
      error: "Could not save that. Try again.",
    });
    expect(outcomes()).toEqual(["started", "failed"]);
    expect(log).toHaveBeenCalled();
  });

  it("stays a success when the refresh fails after the write", async () => {
    quiet();
    mocks.syncVendorEntitlements.mockRejectedValue(new Error("down"));
    mocks.revalidatePath.mockImplementation(() => {
      throw new Error("no cache");
    });
    expect(await action(passInput)).toEqual({ success: true });
    expect(outcomes()).toEqual(["started", "completed"]);
  });
});

const MAY_HAVE_CHANGED = {
  success: false,
  error: "The pass may have changed. Check the pass list before trying again.",
};

describe.each([
  [
    "cancelEventPassAction",
    cancelEventPassAction,
    mocks.cancelEventPass,
    { saved: { status: "cancelled" }, pushes: 1 },
  ],
  [
    "settleEventPassAction",
    settleEventPassAction,
    mocks.settleEventPass,
    { saved: { status: "settled", settledCents: 0 }, pushes: 0 },
  ],
])("%s when the write throws", (_name, action, write, { saved, pushes }) => {
  const readBack = (over: Record<string, unknown>) =>
    mocks.loadVendorEventPasses
      .mockResolvedValueOnce([endedPass()])
      .mockResolvedValueOnce([endedPass(over)]);

  beforeEach(() => {
    quiet();
    mocks.loadVendorEventPasses.mockReset();
    write.mockRejectedValue(new Error("reply lost"));
  });

  it("succeeds when the pass shows the change was saved", async () => {
    readBack(saved);
    expect(await action(passInput)).toEqual({ success: true });
    expect(write).toHaveBeenCalledTimes(1);
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledTimes(pushes);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/admin/vendors/vendor-1",
    );
    expect(outcomes()).toEqual(["started", "completed"]);
  });

  it("says to try again when the pass is still active", async () => {
    readBack({});
    expect(await action(passInput)).toEqual({
      success: false,
      error: "Could not save that. Try again.",
    });
    expect(mocks.syncVendorEntitlements).not.toHaveBeenCalled();
    expect(outcomes()).toEqual(["started", "failed"]);
  });

  it.each([
    [
      "the re-read fails",
      () =>
        mocks.loadVendorEventPasses
          .mockResolvedValueOnce([endedPass()])
          .mockRejectedValueOnce(new Error("db down")),
    ],
    ["the pass is in another state", () => readBack({ status: "expired" })],
    [
      "the pass is gone",
      () =>
        mocks.loadVendorEventPasses
          .mockResolvedValueOnce([endedPass()])
          .mockResolvedValueOnce([]),
    ],
  ])("says to check the list when %s", async (_case, arrange) => {
    arrange();
    expect(await action(passInput)).toEqual(MAY_HAVE_CHANGED);
    // Only a cancel changes what the kits hold, so only it re-sends.
    expect(mocks.syncVendorEntitlements).toHaveBeenCalledTimes(pushes);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      "/admin/vendors/vendor-1",
    );
    expect(console.error).toHaveBeenCalled();
  });
});

describe("settleEventPassAction read back with another figure", () => {
  it("does not claim a settlement it did not make", async () => {
    quiet();
    mocks.loadVendorEventPasses
      .mockReset()
      .mockResolvedValueOnce([endedPass()])
      .mockResolvedValueOnce([
        endedPass({ status: "settled", settledCents: 500 }),
      ]);
    mocks.settleEventPass.mockRejectedValue(new Error("reply lost"));
    expect(await settleEventPassAction(passInput)).toEqual(MAY_HAVE_CHANGED);
  });
});

describe("cancelEventPassAction and the kits", () => {
  it("pushes the change", async () => {
    mocks.loadVendorEventPasses.mockResolvedValue([endedPass()]);
    await cancelEventPassAction(passInput);
    expect(mocks.cancelEventPass).toHaveBeenCalledWith("vendor-1", UUID);
    expect(mocks.syncVendorEntitlements).toHaveBeenCalled();
  });
});

describe("settleEventPassAction figures", () => {
  beforeEach(() => {
    mocks.loadVendorEventPasses.mockResolvedValue([endedPass()]);
    mocks.settleEventPass.mockResolvedValue(true);
  });

  it("owes nothing on a flat pass and audits the figure", async () => {
    await settleEventPassAction(passInput);
    expect(mocks.settleEventPass).toHaveBeenCalledWith({
      vendorId: "vendor-1",
      passId: UUID,
      cents: 0,
      settledBy: "admin-1",
    });
    expect(auditRows()[0].detail).toMatchObject({ settled_cents: 0 });
  });

  it("charges only the shortfall, whatever the client or the kit say", async () => {
    mocks.loadVendorEventPasses.mockResolvedValue([
      endedPass({ prepaidCents: 1000 }),
    ]);
    await settleEventPassAction({ ...passInput, cents: 1 } as typeof passInput);
    expect(mocks.settleEventPass).toHaveBeenCalledWith(
      expect.objectContaining({ cents: 400 }),
    );
    expect(auditRows()[0].detail).toMatchObject({ settled_cents: 400 });
    expect(mocks.getEventPassUsage).not.toHaveBeenCalled();
  });

  it("refuses a pass that has not ended", async () => {
    mocks.loadVendorEventPasses.mockResolvedValue([
      endedPass({ endsAt: "2999-01-01T00:00:00.000Z" }),
    ]);
    expect(await settleEventPassAction(passInput)).toEqual({
      success: false,
      error: "That event pass hasn't ended yet.",
    });
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });
});

describe("repushEntitlementsAction", () => {
  const input = { email: "v@x.com" };

  it("counts accepted and failed pushes and logs the run", async () => {
    mocks.syncVendorEntitlements.mockResolvedValue([
      { kit: "qkit", result: { ok: true, status: 200 } },
      { kit: "loopkit", result: { ok: false, status: 404, kind: "http" } },
    ]);
    expect(await repushEntitlementsAction(input)).toEqual({
      success: true,
      pushed: 1,
      failed: 1,
    });
    expect(auditRows()).toEqual([
      expect.objectContaining({
        action: "merqo.entitlements.repush",
        target_id: "vendor-1",
        detail: { email: "v@x.com" },
      }),
    ]);
  });

  it("refuses without the team check, before any lookup", async () => {
    mocks.requireMerqoTeam.mockRejectedValue(new Error("not team"));
    await expect(repushEntitlementsAction(input)).rejects.toThrow("not team");
    expect(mocks.findVendorId).not.toHaveBeenCalled();
  });

  it("rejects bad input and unknown vendors without logging", async () => {
    expect(await repushEntitlementsAction({ email: "nope" })).toMatchObject({
      success: false,
    });
    mocks.findVendorId.mockResolvedValue(null);
    expect(await repushEntitlementsAction(input)).toMatchObject({
      success: false,
    });
    expect(mocks.syncVendorEntitlements).not.toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("returns a generic error when the lookup or the push fails", async () => {
    const log = quiet();
    mocks.findVendorId.mockRejectedValueOnce(new Error("db down"));
    expect(await repushEntitlementsAction(input)).toMatchObject({
      success: false,
    });
    mocks.syncVendorEntitlements.mockRejectedValue(new Error("down"));
    expect(await repushEntitlementsAction(input)).toMatchObject({
      success: false,
    });
    expect(log).toHaveBeenCalled();
    expect(mocks.insertAudit).not.toHaveBeenCalled();
  });

  it("stays a success when the audit or refresh fails after the push", async () => {
    quiet();
    auditDown();
    mocks.revalidatePath.mockImplementation(() => {
      throw new Error("no cache");
    });
    expect(await repushEntitlementsAction(input)).toMatchObject({
      success: true,
    });
  });
});
