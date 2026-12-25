import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Plan } from "@/lib/pricing/catalog";
import type { SubscriptionRow } from "./store";

const m = vi.hoisted(() => ({
  emailConfigured: vi.fn(),
  sendEmail: vi.fn(),
  load: vi.fn(),
  claim: vi.fn(),
  release: vi.fn(),
  subs: vi.fn(),
  catalog: vi.fn(),
  periodStart: vi.fn(),
}));
vi.mock("@/lib/email/resend", () => ({
  emailConfigured: m.emailConfigured,
  sendEmail: m.sendEmail,
}));
vi.mock("./renewal-reminder-store", () => ({
  loadRenewalsDue: m.load,
  claimRenewalReminder: m.claim,
  releaseRenewalReminder: m.release,
}));
vi.mock("./store", () => ({ loadVendorSubscriptions: m.subs }));
vi.mock("@/lib/pricing/catalog", () => ({ loadPlanCatalog: m.catalog }));
vi.mock("@/lib/plan-orders/store", () => ({
  periodStartSupported: m.periodStart,
}));

import { runRenewalReminders } from "./renewal-reminder";

// Ends 10 January 15:00 in Singapore, so the window opens as 3 January does.
const END = "2027-01-10T07:00:00Z";
const OPENS = Date.parse("2027-01-02T16:00:00Z");
const NOW = Date.parse("2027-01-04T02:00:00Z");

function plan(slug: string, kits: string[], cents = 1600): Plan {
  return {
    slug,
    kind: "kit",
    monthlyCents: cents,
    includedKits: kits,
    active: true,
    founderMonthlyCents: null,
  } as Plan;
}

function sub(over: Partial<SubscriptionRow> = {}): SubscriptionRow {
  return {
    id: "s1",
    planSlug: "qkit",
    status: "active",
    source: "admin_manual",
    currentPeriodEnd: END,
    includedKits: ["qkit"],
    founder: false,
    pauses: [],
    ...over,
  } as SubscriptionRow;
}

/** Stands in for the subscription row the claim writes, so repeated runs see
 *  what an earlier one left behind. */
const row = { end: END, reminded: null as string | null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("PLAN_ORDERS_ENABLED", "true");
  vi.stubEnv("PLAN_ORDERS_RETURN_ORIGIN", "https://merqo.test");
  row.end = END;
  row.reminded = null;
  m.emailConfigured.mockReturnValue(true);
  m.sendEmail.mockResolvedValue(undefined);
  m.periodStart.mockResolvedValue(true);
  m.catalog.mockResolvedValue([plan("qkit", ["qkit"])]);
  m.subs.mockImplementation(async () => [sub({ currentPeriodEnd: row.end })]);
  m.load.mockImplementation(async () =>
    row.reminded === row.end
      ? []
      : [
          {
            subscriptionId: "s1",
            vendorId: "v1",
            planSlug: "qkit",
            periodEnd: row.end,
            email: "a@b.sg",
          },
        ],
  );
  m.claim.mockImplementation(async (_id: string, end: string) => {
    if (row.reminded === end) return false;
    row.reminded = end;
    return true;
  });
  m.release.mockImplementation(async () => {
    row.reminded = null;
  });
});

const sentText = () => m.sendEmail.mock.calls[0][0].text as string;

describe("runRenewalReminders", () => {
  it("looks up to a day past the renewal window", async () => {
    await runRenewalReminders(NOW);
    const [from, to] = m.load.mock.calls[0];
    expect(from.getTime()).toBe(NOW);
    expect(to.getTime()).toBe(NOW + 8 * 86_400_000);
  });

  it("claims the period end, then sends a renewal link", async () => {
    const r = await runRenewalReminders(NOW);
    expect(r).toEqual({ due: 1, sent: 1, failed: 0 });
    expect(m.claim).toHaveBeenCalledWith("s1", END);
    expect(m.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "a@b.sg",
        subject: "Your Merqo Pro plan ends on 10 Jan 2027",
      }),
    );
    expect(sentText()).toContain("https://merqo.test/dashboard");
  });

  it("sends nothing a millisecond before Singapore midnight of D-7", async () => {
    const r = await runRenewalReminders(OPENS - 1);
    expect(r).toEqual({ due: 0, sent: 0, failed: 0 });
    expect(m.claim).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("sends from Singapore midnight of D-7", async () => {
    expect((await runRenewalReminders(OPENS)).sent).toBe(1);
  });

  it.each([
    ["the period has ended", {}, Date.parse(END)],
    [
      "the plan is paused",
      { pauses: [{ startsOn: "2027-01-01", endsOn: "2027-01-08" }] },
      NOW,
    ],
    ["a plan change is scheduled", { scheduledPlanSlug: "all_access" }, NOW],
    ["the subscription is cancelled", { status: "canceled" }, NOW],
  ])("skips when %s", async (_why, over, nowMs) => {
    m.subs.mockResolvedValue([sub(over as Partial<SubscriptionRow>)]);
    const r = await runRenewalReminders(nowMs as number);
    expect(r).toEqual({ due: 0, sent: 0, failed: 0 });
    expect(m.claim).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("does not send when another run holds the claim", async () => {
    m.claim.mockResolvedValue(false);
    const r = await runRenewalReminders(NOW);
    expect(r).toEqual({ due: 1, sent: 0, failed: 0 });
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("sends once per period and again for the next one", async () => {
    await runRenewalReminders(NOW);
    expect(await runRenewalReminders(NOW + 86_400_000)).toEqual({
      due: 0,
      sent: 0,
      failed: 0,
    });
    row.end = "2027-02-10T07:00:00Z";
    const r = await runRenewalReminders(Date.parse("2027-02-04T02:00:00Z"));
    expect(r.sent).toBe(1);
    expect(m.sendEmail).toHaveBeenCalledTimes(2);
  });

  it("releases the claim on a failed send, so the next run retries", async () => {
    m.sendEmail.mockRejectedValueOnce(new Error("resend 500"));
    expect(await runRenewalReminders(NOW)).toEqual({
      due: 1,
      sent: 0,
      failed: 1,
    });
    expect(m.release).toHaveBeenCalledWith("s1", END);
    expect((await runRenewalReminders(NOW)).sent).toBe(1);
  });

  it("carries on after one vendor fails, logging no address", async () => {
    const one = {
      subscriptionId: "s1",
      vendorId: "v1",
      planSlug: "qkit",
      periodEnd: END,
      email: "a@b.sg",
    };
    m.load.mockResolvedValue([
      one,
      { ...one, subscriptionId: "s2", vendorId: "v2", email: "c@d.sg" },
    ]);
    m.subs.mockRejectedValueOnce(new Error("read failed"));
    expect(await runRenewalReminders(NOW)).toEqual({
      due: 1,
      sent: 1,
      failed: 1,
    });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
      "@",
    );
  });

  it.each([
    ["plan orders are off", () => vi.stubEnv("PLAN_ORDERS_ENABLED", "false")],
    [
      "no site origin is set",
      () => vi.stubEnv("PLAN_ORDERS_RETURN_ORIGIN", ""),
    ],
    [
      "renewals cannot be granted",
      () => m.periodStart.mockResolvedValue(false),
    ],
    [
      "the plan is no longer sold",
      () =>
        m.catalog.mockResolvedValue([
          { ...plan("qkit", ["qkit"]), active: false },
        ]),
    ],
    [
      "the plan has no price",
      () => m.catalog.mockResolvedValue([plan("qkit", ["qkit"], 0)]),
    ],
    [
      "another plan shares a kit",
      () => {
        m.catalog.mockResolvedValue([
          plan("qkit", ["qkit", "printkit"]),
          plan("loopkit", ["printkit"]),
        ]);
        m.subs.mockResolvedValue([
          sub(),
          sub({
            id: "s2",
            planSlug: "loopkit",
            currentPeriodEnd: "2027-01-05T00:00:00Z",
          }),
        ]);
      },
    ],
  ])("asks the vendor to contact us when %s", async (_why, arrange) => {
    arrange();
    expect((await runRenewalReminders(NOW)).sent).toBe(1);
    expect(sentText()).toContain("contact us");
    expect(sentText()).not.toContain("https://");
  });

  it("is a no-op that logs once while the migration is missing", async () => {
    m.load.mockResolvedValue(null);
    expect(await runRenewalReminders(NOW)).toEqual({
      due: 0,
      sent: 0,
      failed: 0,
      skipped: "not_migrated",
    });
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(console.error).not.toHaveBeenCalled();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("does nothing while email is not configured", async () => {
    m.emailConfigured.mockReturnValue(false);
    expect((await runRenewalReminders(NOW)).skipped).toBe(
      "email_not_configured",
    );
    expect(m.load).not.toHaveBeenCalled();
  });
});
