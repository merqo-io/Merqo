import { describe, it, expect, vi, beforeEach } from "vitest";

const { fromMock, createServerClientMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  createServerClientMock: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: createServerClientMock,
}));

const { offerMock } = vi.hoisted(() => ({ offerMock: vi.fn() }));
vi.mock("@/lib/entitlements/founder-offer", () => ({
  loadFounderOffer: offerMock,
}));

import { loadPublicPlanCatalog } from "./public-catalog";

function row(slug: string, kind: string, monthly: number, kits: string[]) {
  return {
    slug,
    kind,
    monthly_cents: monthly,
    included_kits: kits,
    active: true,
    price_cents: null,
    duration_days: null,
    founder_monthly_cents: null,
  };
}

const EVENT = {
  ...row("event_pass", "event_pass", 0, ["qkit"]),
  price_cents: 1400,
  duration_days: 3,
};

// Deliberately unordered, with an inactive row, to prove the loader sorts and filters.
const ROWS = [
  { ...row("all_access", "bundle", 3600, ["qkit", "loopkit"]), active: false },
  EVENT,
  { ...row("paykit", "kit", 800, ["paykit"]), active: false },
  {
    ...row("qkit", "kit", 1990, ["qkit", "printkit", "paykit"]),
    founder_monthly_cents: 1490,
  },
  row("free", "free", 0, ["qkit"]),
  { ...row("loopkit", "kit", 1000, ["loopkit"]), active: false },
  { ...row("stockkit", "kit", 1500, ["stockkit"]), active: false },
];

function mockQuery(result: { data: unknown; error: unknown }) {
  const q = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    then: (resolve: (v: unknown) => unknown) => resolve(result),
  };
  fromMock.mockReturnValue(q);
  return q;
}

beforeEach(() => {
  fromMock.mockReset();
  createServerClientMock.mockReset();
  createServerClientMock.mockReturnValue({ from: fromMock });
  offerMock.mockReset();
  offerMock.mockRejectedValue(new Error("not under test"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadPublicPlanCatalog founders", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("exposes only the public offer fields and the founder price", async () => {
    mockQuery({ data: ROWS, error: null });
    offerMock.mockResolvedValue({
      cap: 20,
      spotsLeft: 7,
      closesAt: new Date("2027-03-02T00:00:00Z"),
      closedByDate: false,
      open: true,
      opensAt: "2027-01-01T00:00:00Z",
    });
    const out = await loadPublicPlanCatalog();
    expect(out.founders).toEqual({
      cap: 20,
      spots_left: 7,
      closes_at: "2027-03-02T00:00:00.000Z",
      open: true,
      monthly_cents: 1490,
      annual_cents: 14900,
    });
  });

  it("reports a closed offer with a null date before an open date is set", async () => {
    mockQuery({ data: ROWS, error: null });
    offerMock.mockResolvedValue({
      cap: 20,
      spotsLeft: 0,
      closesAt: null,
      closedByDate: false,
      open: false,
      opensAt: null,
    });
    const out = await loadPublicPlanCatalog();
    expect(out.founders).toEqual({
      cap: 20,
      spots_left: 0,
      closes_at: null,
      open: false,
      monthly_cents: 1490,
      annual_cents: 14900,
    });
  });

  it("omits founders but still returns plans when the lookup fails", async () => {
    mockQuery({ data: ROWS, error: null });
    offerMock.mockRejectedValue(new Error("db"));
    const out = await loadPublicPlanCatalog();
    expect(out).not.toHaveProperty("founders");
    expect(out.plans.length).toBeGreaterThan(0);
  });
});

describe("loadPublicPlanCatalog", () => {
  it("omits founders when no active plan carries a founder price", async () => {
    mockQuery({
      data: ROWS.map((r) => ({ ...r, founder_monthly_cents: null })),
      error: null,
    });
    const out = await loadPublicPlanCatalog();
    expect(out).not.toHaveProperty("founders");
  });

  it("maps rows to the contract shape ordered by monthly price", async () => {
    mockQuery({ data: ROWS, error: null });
    const out = await loadPublicPlanCatalog();
    expect(out.plans.map((p) => [p.slug, p.monthly_cents])).toEqual([
      ["free", 0],
      ["qkit", 1990],
    ]);
    expect(out.plans[1]).toEqual({
      slug: "qkit",
      kind: "kit",
      name: "Pro",
      monthly_cents: 1990,
      annual_cents: 19900,
      kits: ["qkit", "printkit", "paykit"],
    });
  });

  it("excludes inactive rows and event_pass from plans and maps the pass terms", async () => {
    mockQuery({ data: ROWS, error: null });
    const out = await loadPublicPlanCatalog();
    const slugs = out.plans.map((p) => p.slug);
    for (const off of ["paykit", "loopkit", "stockkit", "all_access"]) {
      expect(slugs).not.toContain(off);
    }
    expect(slugs).not.toContain("event_pass");
    expect(slugs).not.toContain("starter");
    expect(out.event_pass).toEqual({
      price_cents: 1400,
      days: 3,
    });
  });

  it("queries active rows through the anon key with no cookies", async () => {
    const q = mockQuery({ data: ROWS, error: null });
    await loadPublicPlanCatalog();
    expect(q.eq).toHaveBeenCalledWith("active", true);
    const opts = createServerClientMock.mock.calls[0][2];
    expect(opts.cookies.getAll()).toEqual([]);
    expect(fromMock).toHaveBeenCalledWith("plans");
  });

  it("throws on a database error", async () => {
    mockQuery({ data: null, error: { message: "boom" } });
    await expect(loadPublicPlanCatalog()).rejects.toThrow(/boom/);
  });

  it("throws when rows fail validation", async () => {
    mockQuery({ data: [{ slug: 1 }], error: null });
    await expect(loadPublicPlanCatalog()).rejects.toThrow();
  });

  it("throws when no event pass terms exist", async () => {
    mockQuery({ data: [row("free", "free", 0, ["qkit"])], error: null });
    await expect(loadPublicPlanCatalog()).rejects.toThrow(/event pass/);
  });
});
