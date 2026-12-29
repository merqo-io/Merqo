// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const {
  requireMerqoTeamMock,
  getVendorGrantMock,
  listProductsMock,
  listLiveProductsMock,
  listPushOnlyProductsMock,
  loadSyncRowsMock,
  getVendorActivityMock,
  recordAuditMock,
  notFoundMock,
  findVendorIdMock,
  countFoundersMock,
  getPendingRequestMock,
  getVendorEmailMock,
  redirectMock,
  hasVendorRecordMock,
  listActivityMock,
  getVendorPendingRequestMock,
} = vi.hoisted(() => ({
  getVendorPendingRequestMock: vi.fn(),
  listActivityMock: vi.fn(),
  hasVendorRecordMock: vi.fn(),
  getVendorEmailMock: vi.fn(),
  redirectMock: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  }),
  findVendorIdMock: vi.fn(),
  countFoundersMock: vi.fn(),
  getPendingRequestMock: vi.fn(),
  requireMerqoTeamMock: vi.fn(),
  getVendorGrantMock: vi.fn(),
  listProductsMock: vi.fn(),
  listLiveProductsMock: vi.fn(),
  listPushOnlyProductsMock: vi.fn(),
  loadSyncRowsMock: vi.fn(),
  getVendorActivityMock: vi.fn(),
  recordAuditMock: vi.fn(),
  notFoundMock: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/lib/admin-activity", () => ({ listActivity: listActivityMock }));
vi.mock("@/lib/team", () => ({ requireMerqoTeam: requireMerqoTeamMock }));
vi.mock("@/lib/admin", () => ({
  getVendorEmail: getVendorEmailMock,
  getVendorGrant: getVendorGrantMock,
  hasVendorRecord: hasVendorRecordMock,
  listProducts: listProductsMock,
  recordAudit: recordAuditMock,
}));
vi.mock("@/lib/products", () => ({
  listLiveProducts: listLiveProductsMock,
  listPushOnlyProducts: listPushOnlyProductsMock,
}));
vi.mock("@/lib/vendor-activity-client", () => ({
  getVendorActivity: getVendorActivityMock,
}));
vi.mock("next/navigation", () => ({
  notFound: notFoundMock,
  redirect: redirectMock,
}));
vi.mock("@/lib/entitlements/store", () => ({
  FOUNDER_CAP: 20,
  findVendorId: findVendorIdMock,
  countFounders: countFoundersMock,
  loadFounderNumber: vi.fn().mockResolvedValue(7),
  loadVendorSubscriptions: vi.fn().mockResolvedValue([
    {
      id: "sub-1",
      planSlug: "qkit",
      interval: "month",
      status: "active",
      currentPeriodStart: "2026-11-01T00:00:00Z",
      currentPeriodEnd: "2026-12-01T00:00:00Z",
      renewalAnchor: "2026-12-01T00:00:00Z",
      lockedPriceCents: 1600,
      includedKits: ["qkit", "printkit"],
      source: "admin_manual",
      founder: true,
      founderUntil: "2099-01-01T00:00:00Z",
    },
    {
      id: "sub-2",
      planSlug: "loopkit",
      interval: "month",
      status: "active",
      currentPeriodStart: "2020-01-01T00:00:00Z",
      currentPeriodEnd: "2020-02-01T00:00:00Z",
      renewalAnchor: "2020-02-01T00:00:00Z",
      lockedPriceCents: 900,
      includedKits: ["paykit"],
      source: "admin_manual",
      founder: false,
      founderUntil: null,
    },
  ]),
  loadVendorEventPasses: vi.fn().mockResolvedValue([
    {
      id: "pass-1",
      startsAt: "2026-12-01T00:00:00Z",
      endsAt: "2026-12-03T00:00:00Z",
      prepaidCents: 1400,
      status: "active",
    },
  ]),
  loadSyncRows: loadSyncRowsMock,
}));
vi.mock("@/lib/pricing/catalog", () => ({
  loadPlanCatalog: vi.fn().mockResolvedValue([
    {
      slug: "qkit",
      kind: "kit",
      monthlyCents: 1600,
      includedKits: ["qkit"],
      active: true,
      eventPass: null,
    },
    {
      slug: "paykit",
      kind: "kit",
      monthlyCents: 800,
      includedKits: ["paykit"],
      active: false,
      eventPass: null,
    },
    {
      slug: "event_pass",
      kind: "event_pass",
      monthlyCents: 0,
      includedKits: ["qkit"],
      active: true,
      eventPass: {
        priceCents: 1400,
        durationDays: 3,
      },
    },
  ]),
}));
vi.mock("@/lib/subscription-requests", () => ({
  getPendingRequest: getPendingRequestMock,
  getVendorPendingRequest: getVendorPendingRequestMock,
}));
vi.mock("@/lib/event-pass-usage-client", () => ({
  getEventPassUsage: vi.fn().mockResolvedValue({ ok: false }),
}));
vi.mock("@/lib/entitlements/trial-store", () => ({
  loadVendorTrial: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/entitlements/ledger", () => ({
  listVendorPayments: vi.fn().mockResolvedValue([]),
}));
vi.mock("../../billing/payment-actions", () => ({
  recordPaymentAction: vi.fn(),
  deletePaymentAction: vi.fn(),
}));
vi.mock("./trial-actions", () => ({
  checkFirstOrderAction: vi.fn(),
  setTrialUenAction: vi.fn(),
  overrideTrialAction: vi.fn(),
}));
vi.mock("@/lib/entitlements/founder-offer", () => ({
  loadFounderOffer: vi.fn().mockResolvedValue({ open: true }),
}));
vi.mock("./subscription-actions", () => ({
  settleEventPassAction: vi.fn(),
  refundEndSubscriptionAction: vi.fn(),
  grantSubscriptionAction: vi.fn(),
  cancelSubscriptionAction: vi.fn(),
  mintEventPassAction: vi.fn(),
  cancelEventPassAction: vi.fn(),
  repushEntitlementsAction: vi.fn(),
}));

import VendorDetailPage, { metadata } from "./page";

const VENDOR_ID = "22222222-2222-4222-8222-222222222222";
const REQUEST_ID = "11111111-1111-4111-8111-111111111111";

const open = (id: string, search: Record<string, string> = {}) =>
  VendorDetailPage({
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve(search),
  });

const GRANT = {
  email: "vendor@business.sg",
  kits: [
    { slug: "qkit", name: "qkit", status: "active" as const },
    { slug: "loopkit", name: "loopkit", status: "waitlist" as const },
  ],
};

describe("VendorDetailPage", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T00:00:00Z"));
    vi.clearAllMocks();
    requireMerqoTeamMock.mockResolvedValue({ user: { id: "admin-1" } });
    getVendorGrantMock.mockResolvedValue(GRANT);
    listProductsMock.mockResolvedValue([]);
    findVendorIdMock.mockResolvedValue(VENDOR_ID);
    getVendorEmailMock.mockResolvedValue("vendor@business.sg");
    hasVendorRecordMock.mockResolvedValue(true);
    countFoundersMock.mockResolvedValue(7);
    getPendingRequestMock.mockResolvedValue(null);
    listActivityMock.mockResolvedValue({ rows: [], total: 0 });
    getVendorPendingRequestMock.mockResolvedValue(null);
    listPushOnlyProductsMock.mockResolvedValue([
      {
        slug: "printkit",
        app_url: "https://printkit.test",
        metrics_secret: "s9",
      },
    ]);
    loadSyncRowsMock.mockResolvedValue([
      {
        kitSlug: "qkit",
        lastStatus: "failed",
        lastHttpStatus: 404,
        lastAttemptAt: "2026-11-02T00:00:00Z",
        lastSuccessAt: null,
        tier: "qkit",
      },
    ]);
    listLiveProductsMock.mockResolvedValue([
      { slug: "qkit", app_url: "https://qkit.test", metrics_secret: "s1" },
      {
        slug: "loopkit",
        app_url: "https://loopkit.test",
        metrics_secret: "s2",
      },
    ]);
  });

  it("renders an activity card only for kits the vendor is active on", async () => {
    getVendorActivityMock.mockResolvedValue({
      ok: true,
      slug: "qkit",
      data: {
        active: true,
        plan: "pro",
        status: "healthy",
        metrics: [{ label: "Orders (30d)", value: "42" }],
        lastActivityAt: "2026-08-20T00:00:00.000Z",
      },
    });

    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({}),
      }),
    );

    // Only the active kit (qkit) is queried — loopkit is waitlist-only.
    expect(getVendorActivityMock).toHaveBeenCalledTimes(1);
    expect(getVendorActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({ slug: "qkit" }),
      "vendor@business.sg",
    );
    // The push state row shows the kit name and plan label, so the slug appears in the Kits list and the Activity card only.
    expect(screen.getAllByText("qkit")).toHaveLength(2);
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText("healthy")).toBeInTheDocument();
    // A kit that does not report incidents yet still renders the empty list.
    expect(
      screen.getByText("No incidents in the last 72 hours"),
    ).toBeInTheDocument();
  });

  it.each([
    ["healthy" as const, "Healthy"],
    [null, "No status"],
  ])("heads the page with the status %s reads as %s", async (status, label) => {
    getVendorActivityMock.mockResolvedValue({
      ok: true,
      slug: "qkit",
      data: {
        active: true,
        plan: "pro",
        status,
        metrics: [],
        lastActivityAt: null,
      },
    });

    render(await open(VENDOR_ID));

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("adds printkit to the activity candidates when it has a sync row", async () => {
    loadSyncRowsMock.mockResolvedValue([
      {
        kitSlug: "printkit",
        lastStatus: "ok",
        lastHttpStatus: 200,
        lastAttemptAt: "2026-11-02T00:00:00Z",
        lastSuccessAt: "2026-11-02T00:00:00Z",
        tier: "paid",
      },
    ]);
    getVendorActivityMock.mockResolvedValue({ ok: false, slug: "x" });

    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(
      getVendorActivityMock.mock.calls.map(([kit]) => kit.slug).sort(),
    ).toEqual(["printkit", "qkit"]);
    expect(
      screen.getByText("Couldn't load activity from printkit"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Included with QKit Full, no grant needed"),
    ).toBeInTheDocument();
  });

  it("shows the Kit activity section for a vendor with only a printkit sync row", async () => {
    getVendorGrantMock.mockResolvedValue({
      email: "vendor@business.sg",
      kits: [],
    });
    loadSyncRowsMock.mockResolvedValue([
      {
        kitSlug: "printkit",
        lastStatus: "ok",
        lastHttpStatus: 200,
        lastAttemptAt: "2026-11-02T00:00:00Z",
        lastSuccessAt: "2026-11-02T00:00:00Z",
        tier: "paid",
      },
    ]);
    getVendorActivityMock.mockResolvedValue({
      ok: true,
      slug: "printkit",
      data: {
        active: false,
        plan: null,
        status: null,
        metrics: [],
        lastActivityAt: null,
      },
    });

    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(
      screen.getByRole("heading", { name: "Kit activity" }),
    ).toBeInTheDocument();
    expect(getVendorActivityMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("No activity yet")).toBeInTheDocument();
  });

  it("shows no printkit card for a free-tier or skipped printkit sync row", async () => {
    loadSyncRowsMock.mockResolvedValue([
      {
        kitSlug: "printkit",
        lastStatus: "ok",
        lastHttpStatus: 200,
        lastAttemptAt: "2026-11-02T00:00:00Z",
        lastSuccessAt: "2026-11-02T00:00:00Z",
        tier: "free",
      },
    ]);
    getVendorActivityMock.mockResolvedValue({ ok: false, slug: "x" });
    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(getVendorActivityMock.mock.calls.map(([kit]) => kit.slug)).toEqual([
      "qkit",
    ]);
  });

  it("does not query printkit when the vendor has no printkit sync row", async () => {
    getVendorActivityMock.mockResolvedValue({ ok: false, slug: "x" });
    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(getVendorActivityMock.mock.calls.map(([kit]) => kit.slug)).toEqual([
      "qkit",
    ]);
  });

  it("shows the vendor's payments with a record form", async () => {
    getVendorActivityMock.mockResolvedValue({ ok: false });
    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(
      screen.getByRole("heading", { name: "Payments" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Record payment" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No payments recorded yet.")).toBeInTheDocument();
  });

  it("renders a kit's incidents on its activity card", async () => {
    getVendorActivityMock.mockResolvedValue({
      ok: true,
      slug: "qkit",
      data: {
        active: true,
        plan: "free",
        status: "attention",
        metrics: [],
        lastActivityAt: null,
        incidents: [
          {
            kind: "webhook_rejected",
            count: 2,
            lastAt: "2026-10-28T00:00:00Z",
          },
        ],
      },
    });

    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(screen.getByText("Webhook rejected")).toBeInTheDocument();
    expect(screen.getByText("×2")).toBeInTheDocument();
  });

  it("renders no Kit activity section when the vendor has no active kits", async () => {
    getVendorGrantMock.mockResolvedValue({
      email: "vendor@business.sg",
      kits: [{ slug: "qkit", name: "qkit", status: "waitlist" as const }],
    });

    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(getVendorActivityMock).not.toHaveBeenCalled();
    expect(screen.queryByText("Kit activity")).not.toBeInTheDocument();
  });

  it("audits the drill-in once with a 12-char email hash, never the raw email", async () => {
    getVendorActivityMock.mockResolvedValue({ ok: false, slug: "qkit" });

    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(recordAuditMock).toHaveBeenCalledTimes(1);
    const [adminId, action, target, detail] = recordAuditMock.mock.calls[0];
    expect(adminId).toBe("admin-1");
    expect(action).toBe("view_vendor");
    expect(target).toBe(VENDOR_ID);
    const expected = createHash("sha256")
      .update("vendor@business.sg")
      .digest("hex")
      .slice(0, 12);
    expect(detail).toEqual({ email_hash: expected });
    expect(JSON.stringify(recordAuditMock.mock.calls)).not.toMatch(/business/i);
  });

  it.each([null, { email: "vendor@business.sg", kits: [] }])(
    "offers no controls for an account with no kits and no records",
    async (grant) => {
      getVendorGrantMock.mockResolvedValue(grant);
      hasVendorRecordMock.mockResolvedValue(false);

      render(await open(VENDOR_ID));

      expect(hasVendorRecordMock).toHaveBeenCalledWith(VENDOR_ID);
      expect(
        screen.getByRole("heading", { level: 1, name: "vendor@business.sg" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "This account has no kits or billing records, so it may not be a vendor.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getAllByRole("link").map((a) => a.getAttribute("href")),
      ).toEqual(["/admin/vendors", `/admin/activity?vendor=${VENDOR_ID}`]);
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(document.querySelector("main")).toHaveClass("max-w-screen-2xl");
      expect(recordAuditMock).toHaveBeenCalledTimes(1);
    },
  );

  it("keeps the full page for an account with kits, without a record check", async () => {
    hasVendorRecordMock.mockResolvedValue(false);

    render(await open(VENDOR_ID));

    expect(hasVendorRecordMock).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Record payment" }),
    ).toBeInTheDocument();
    expect(document.querySelector("main")).toHaveClass("max-w-screen-2xl");
  });

  it("fails, rather than calling an account no vendor, when the record check fails", async () => {
    getVendorGrantMock.mockResolvedValue(null);
    hasVendorRecordMock.mockRejectedValue(new Error("trials read: down"));

    await expect(open(VENDOR_ID)).rejects.toThrow("trials read: down");
  });

  it("opens a vendor who has records but no kits left", async () => {
    getVendorGrantMock.mockResolvedValue(null);

    render(await open(VENDOR_ID));

    expect(
      screen.getByRole("heading", { level: 1, name: "vendor@business.sg" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No kits yet. Grant one above."),
    ).toBeInTheDocument();
  });

  it("links to the vendor's own activity with a full-size target", async () => {
    render(await open(VENDOR_ID));

    const link = screen.getByRole("link", { name: "All activity" });
    expect(link).toHaveAttribute("href", `/admin/activity?vendor=${VENDOR_ID}`);
    expect(link).toHaveClass("h-11");
    expect(listActivityMock).toHaveBeenCalledWith(
      { action: null, from: null, to: null, page: 1, vendor: VENDOR_ID },
      { hideViews: true },
    );
  });

  it.each(["vendor-1", "not%", `${VENDOR_ID}x`])(
    "calls notFound for the invalid value %s",
    async (id) => {
      await expect(open(id)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(getVendorEmailMock).not.toHaveBeenCalled();
    },
  );

  it("calls notFound for an id with no account", async () => {
    getVendorEmailMock.mockResolvedValue(null);

    await expect(open(VENDOR_ID)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(recordAuditMock).not.toHaveBeenCalled();
  });

  it("redirects an old email address to the id page, keeping the query", async () => {
    await expect(
      open("Vendor%40Business.sg", { request: REQUEST_ID }),
    ).rejects.toThrow(
      `NEXT_REDIRECT /admin/vendors/${VENDOR_ID}?request=${REQUEST_ID}`,
    );
    expect(findVendorIdMock).toHaveBeenCalledWith("vendor@business.sg");
    expect(recordAuditMock).not.toHaveBeenCalled();
  });

  it("sends an email with no account to the list, without the email", async () => {
    findVendorIdMock.mockResolvedValue(null);

    await expect(
      open("ghost%40business.sg", { request: REQUEST_ID }),
    ).rejects.toThrow(/^NEXT_REDIRECT \/admin\/vendors\?no-account=1$/);
  });

  it("checks staff access before looking an email up", async () => {
    requireMerqoTeamMock.mockRejectedValue(new Error("NEXT_REDIRECT /login"));

    await expect(open("vendor%40business.sg")).rejects.toThrow("/login");
    expect(findVendorIdMock).not.toHaveBeenCalled();
  });

  it("fails, rather than showing an empty vendor, when a read fails", async () => {
    getVendorEmailMock.mockRejectedValue(new Error("read user: down"));

    await expect(open(VENDOR_ID)).rejects.toThrow("read user: down");
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  it("lists an open request under Needs attention without ?request=", async () => {
    getVendorPendingRequestMock.mockResolvedValue({
      id: REQUEST_ID,
      planSlug: "qkit",
      kind: "upgrade",
    });

    render(await open(VENDOR_ID));

    expect(getVendorPendingRequestMock).toHaveBeenCalledWith(VENDOR_ID);
    expect(
      within(screen.getByRole("region", { name: "Needs attention" })).getByText(
        /Open request: upgrade to/,
      ),
    ).toBeInTheDocument();
  });

  it("renders the subscription, event pass and push state sections", async () => {
    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(
      screen.getByText(
        "S$16.00 per month. Period 1 Nov 2026 to 1 Dec 2026. Ends 1 Dec 2026; renew by granting again.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Show 1 past subscriptions" }),
    );
    expect(screen.getAllByText("Lapsed")).toHaveLength(1);
    expect(
      screen.getByRole("switch", { name: /Replace current plan \(.*\)/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Founder #07 until 1 Jan 2099/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Founder slots left: 13 of 20/),
    ).toBeInTheDocument();
    expect(screen.getByText("S$14.00 prepaid")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    // Once under "Needs attention", once beside the failed push.
    expect(screen.getAllByText("HTTP 404")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Re-push to kits" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Mint event pass" }),
    ).toBeInTheDocument();
  });

  it("offers only plans that are on sale in the grant form", async () => {
    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(screen.getByRole("combobox", { name: "Plan" })).toHaveTextContent(
      "Pro (S$16.00 a month)",
    );
    expect(screen.queryByText(/PayKit/)).not.toBeInTheDocument();
  });

  it("shows an open request and ignores a malformed request id", async () => {
    getPendingRequestMock.mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      planSlug: "qkit",
      kind: "upgrade",
    });
    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({
          request: "11111111-1111-4111-8111-111111111111",
        }),
      }),
    );
    expect(screen.getAllByText(/Open request: upgrade to/)).toHaveLength(1);
    expect(getPendingRequestMock).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111111111",
      VENDOR_ID,
    );

    getPendingRequestMock.mockClear();
    render(
      await VendorDetailPage({
        params: Promise.resolve({ id: VENDOR_ID }),
        searchParams: Promise.resolve({ request: "not-a-uuid" }),
      }),
    );
    expect(getPendingRequestMock).not.toHaveBeenCalled();
  });

  it("keeps the shared order of the vendor page", async () => {
    getVendorActivityMock.mockResolvedValue({ ok: false, slug: "qkit" });

    render(await open(VENDOR_ID));

    expect(
      screen.getByRole("heading", { level: 1, name: "vendor@business.sg" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 3,
        name: "Grant or change a subscription",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Mint an event pass" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual([
      "Actions",
      "Needs attention",
      "Kits",
      "Subscriptions",
      "Event passes",
      "Kit entitlements",
      "Free trial",
      "Payments",
      "Kit activity",
      "Recent activity",
    ]);
  });

  it("splits the panels into two wide columns after the subscription panels", async () => {
    getVendorActivityMock.mockResolvedValue({ ok: false, slug: "qkit" });

    render(await open(VENDOR_ID));

    const columns = new Map<HTMLElement, (string | null)[]>();
    for (const heading of screen.getAllByRole("heading", { level: 2 })) {
      const column = heading.closest("section")!.parentElement!;
      columns.set(column, [
        ...(columns.get(column) ?? []),
        heading.textContent,
      ]);
    }
    expect([...columns.values()]).toEqual(
      expect.arrayContaining([
        ["Kits", "Subscriptions", "Event passes", "Kit entitlements"],
        ["Free trial", "Payments", "Kit activity"],
      ]),
    );
  });

  it("keeps every control when the activity log cannot be read", async () => {
    getVendorActivityMock.mockResolvedValue({ ok: false, slug: "qkit" });
    listActivityMock.mockResolvedValue(null);

    render(await open(VENDOR_ID));

    expect(document.querySelector("main")).toHaveClass("max-w-screen-2xl");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load recent activity.",
    );
    expect(screen.getByRole("link", { name: "All activity" })).toHaveAttribute(
      "href",
      `/admin/activity?vendor=${VENDOR_ID}`,
    );
    expect(
      screen.queryByText("No activity recorded yet."),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual([
      "Actions",
      "Needs attention",
      "Kits",
      "Subscriptions",
      "Event passes",
      "Kit entitlements",
      "Free trial",
      "Payments",
      "Kit activity",
      "Recent activity",
    ]);
    expect(
      screen.getByRole("button", { name: "Grant access" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Re-push to kits" }),
    ).toBeInTheDocument();
  });

  it.each<[string, Record<string, string>, string]>([
    ["no query", {}, "?"],
    ["a request", { request: REQUEST_ID }, `?request=${REQUEST_ID}`],
    ["a malformed request", { request: "a&b=c" }, "?"],
    [
      "other query values",
      { request: REQUEST_ID, "no-account": "1" },
      `?request=${REQUEST_ID}`,
    ],
  ])("retries the activity log with %s", async (_, search, href) => {
    listActivityMock.mockResolvedValue(null);

    render(await open(VENDOR_ID, search));

    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute(
      "href",
      href,
    );
  });

  it("keeps the vendor's email out of the page title", () => {
    expect(metadata).toEqual({ title: "Vendor" });
  });
});
