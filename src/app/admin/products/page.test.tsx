// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

const { requireMerqoTeamMock, listLiveProductsMock, listPushOnlyMock } =
  vi.hoisted(() => ({
    requireMerqoTeamMock: vi.fn(),
    listLiveProductsMock: vi.fn(),
    listPushOnlyMock: vi.fn(),
  }));

vi.mock("@/lib/team", () => ({ requireMerqoTeam: requireMerqoTeamMock }));
vi.mock("@/lib/products", () => ({
  listLiveProducts: listLiveProductsMock,
  listPushOnlyProducts: listPushOnlyMock,
}));
vi.mock("@/lib/metrics-client", () => ({ fetchProductMetrics: vi.fn() }));
vi.mock("./product-health-card", () => ({ ProductHealthCard: () => null }));
vi.mock("./tenant-health-section", () => ({ TenantHealthSection: () => null }));

import AdminProductsPage, { metadata } from "./page";

describe("AdminProductsPage", () => {
  beforeEach(() => {
    listPushOnlyMock.mockResolvedValue([]);
  });

  it("renders the shared header and an empty state", async () => {
    requireMerqoTeamMock.mockResolvedValue(undefined);
    listLiveProductsMock.mockResolvedValue([]);

    const { container } = render(await AdminProductsPage());
    expect(container.querySelector("main")).toHaveClass("max-w-screen-2xl");

    expect(metadata.title).toBe("Products");
    expect(screen.getByText("Admin")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Products" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "No live products yet. Kits show up here once they go live.",
      ),
    ).toBeInTheDocument();
  });

  it("still renders when the push-only registry read fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    requireMerqoTeamMock.mockResolvedValue(undefined);
    listLiveProductsMock.mockResolvedValue([]);
    listPushOnlyMock.mockRejectedValue(new Error("db down"));

    render(await AdminProductsPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Products" }),
    ).toBeInTheDocument();
    errorSpy.mockRestore();
  });
});
