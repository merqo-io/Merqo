// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  listVendorGrantsMock,
  vendorIdsByEmailMock,
  getTenantHealthMock,
  loadEmailsWithSyncRowMock,
} = vi.hoisted(() => ({
  vendorIdsByEmailMock: vi.fn(),
  listVendorGrantsMock: vi.fn(),
  getTenantHealthMock: vi.fn(),
  loadEmailsWithSyncRowMock: vi.fn(),
}));

vi.mock("@/lib/admin", () => ({
  listVendorGrants: listVendorGrantsMock,
  vendorIdsByEmail: vendorIdsByEmailMock,
}));
vi.mock("@/lib/entitlements/store", () => ({
  loadEmailsWithSyncRow: loadEmailsWithSyncRowMock,
}));
vi.mock("@/lib/tenant-health", () => ({
  getTenantHealth: getTenantHealthMock,
}));

import { TenantHealthSection } from "./tenant-health-section";

const PRODUCTS = [
  {
    slug: "qkit",
    name: "qkit",
    app_url: "https://q.test",
    metrics_url: null,
    metrics_secret: null,
    provision_secret: null,
  },
  {
    slug: "paykit",
    name: "paykit",
    app_url: "https://p.test",
    metrics_url: null,
    metrics_secret: null,
    provision_secret: null,
  },
];

const PRINTKIT = {
  slug: "printkit",
  name: "printkit",
  app_url: "https://pk.test",
  metrics_url: null,
  metrics_secret: null,
  provision_secret: null,
};

describe("TenantHealthSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vendorIdsByEmailMock.mockResolvedValue({ "a@x.sg": "vendor-a" });
    listVendorGrantsMock.mockResolvedValue([
      {
        email: "a@x.sg",
        kits: [
          { slug: "qkit", name: "qkit", status: "active" },
          { slug: "paykit", name: "paykit", status: "active" },
        ],
      },
      {
        email: "w@x.sg",
        kits: [{ slug: "qkit", name: "qkit", status: "waitlist" }],
      },
    ]);
  });

  it("still shows the rows, as plain text, when the id lookup fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vendorIdsByEmailMock.mockRejectedValue(new Error("list users: down"));
    getTenantHealthMock.mockResolvedValue([
      { email: "a@x.sg", worst: "ok", perKit: [] },
    ]);

    render(await TenantHealthSection({ products: PRODUCTS }));

    expect(screen.getByText("a@x.sg")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "a@x.sg" })).toBeNull();
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain("@");
    log.mockRestore();
  });

  it("passes only active kits to getTenantHealth and renders rows", async () => {
    getTenantHealthMock.mockResolvedValue([
      {
        email: "a@x.sg",
        worst: "attention",
        perKit: [
          {
            slug: "qkit",
            status: null,
            incidentCount: 0,
            lastAt: null,
            ok: false,
          },
          {
            slug: "paykit",
            status: "healthy",
            incidentCount: 4,
            lastAt: "2026-10-28T00:00:00Z",
            ok: true,
          },
        ],
      },
    ]);

    render(await TenantHealthSection({ products: PRODUCTS }));

    expect(getTenantHealthMock).toHaveBeenCalledWith(PRODUCTS, [
      { email: "a@x.sg", kits: ["qkit", "paykit"] },
    ]);
    expect(vendorIdsByEmailMock).toHaveBeenCalledTimes(1);
    expect(vendorIdsByEmailMock).toHaveBeenCalledWith(["a@x.sg"]);
    const link = screen.getByRole("link", { name: "a@x.sg" });
    expect(link).toHaveAttribute("href", "/admin/vendors/vendor-a");

    const row = link.closest("tr");
    expect(row).not.toBeNull();
    const cells = within(row as HTMLElement);
    expect(cells.getByText("No data")).toBeInTheDocument();
    expect(cells.getByText("4 incidents")).toBeInTheDocument();
  });

  it("renders an empty state when no vendor needs attention", async () => {
    getTenantHealthMock.mockResolvedValue([]);
    render(await TenantHealthSection({ products: PRODUCTS }));
    expect(
      screen.getByText("No vendor has incidents or stuck work right now."),
    ).toBeInTheDocument();
  });

  it("adds a push-only kit to vendors with a sync row, grant or not", async () => {
    loadEmailsWithSyncRowMock.mockResolvedValue(["a@x.sg", "print@x.sg"]);
    getTenantHealthMock.mockResolvedValue([]);

    render(
      await TenantHealthSection({
        products: PRODUCTS,
        pushOnlyProducts: [PRINTKIT],
      }),
    );

    expect(loadEmailsWithSyncRowMock).toHaveBeenCalledWith("printkit");
    expect(getTenantHealthMock).toHaveBeenCalledWith(
      [...PRODUCTS, PRINTKIT],
      [
        { email: "a@x.sg", kits: ["qkit", "paykit", "printkit"] },
        { email: "print@x.sg", kits: ["printkit"] },
      ],
    );
  });

  it("keeps the grant email's case when merging a push-only match", async () => {
    listVendorGrantsMock.mockResolvedValue([
      {
        email: "Mixed@X.sg",
        kits: [{ slug: "qkit", name: "qkit", status: "active" }],
      },
    ]);
    loadEmailsWithSyncRowMock.mockResolvedValue(["mixed@x.sg"]);
    getTenantHealthMock.mockResolvedValue([]);

    render(
      await TenantHealthSection({
        products: PRODUCTS,
        pushOnlyProducts: [PRINTKIT],
      }),
    );

    expect(getTenantHealthMock).toHaveBeenCalledWith(
      [...PRODUCTS, PRINTKIT],
      [{ email: "Mixed@X.sg", kits: ["qkit", "printkit"] }],
    );
  });

  it("falls back to grant-only health when the push-only lookup fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    loadEmailsWithSyncRowMock.mockRejectedValue(new Error("db down"));
    getTenantHealthMock.mockResolvedValue([]);

    render(
      await TenantHealthSection({
        products: PRODUCTS,
        pushOnlyProducts: [PRINTKIT],
      }),
    );

    expect(getTenantHealthMock).toHaveBeenCalledWith(
      [...PRODUCTS, PRINTKIT],
      [{ email: "a@x.sg", kits: ["qkit", "paykit"] }],
    );
    expect(
      screen.getByText("No vendor has incidents or stuck work right now."),
    ).toBeInTheDocument();
    errorSpy.mockRestore();
  });
});
