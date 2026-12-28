// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  requireMerqoTeamMock,
  listVendorGrantsMock,
  listProductsMock,
  vendorIdsByEmailMock,
} = vi.hoisted(() => ({
  requireMerqoTeamMock: vi.fn(),
  listVendorGrantsMock: vi.fn(),
  listProductsMock: vi.fn(),
  vendorIdsByEmailMock: vi.fn(),
}));

vi.mock("@/lib/team", () => ({ requireMerqoTeam: requireMerqoTeamMock }));
vi.mock("@/lib/admin", () => ({
  listVendorGrants: listVendorGrantsMock,
  listProducts: listProductsMock,
  vendorIdsByEmail: vendorIdsByEmailMock,
}));
vi.mock("@/lib/entitlements/store", () => ({
  FOUNDER_CAP: 20,
  countFounders: vi.fn().mockResolvedValue(5),
}));
vi.mock("./grant-form", () => ({ GrantForm: () => <form>grant form</form> }));
vi.mock("./actions", () => ({ revokeKitAction: vi.fn() }));

import VendorsPage, { metadata } from "./page";

const ID = "22222222-2222-4222-8222-222222222222";
const grant = (email: string, slug = "qkit", status = "active") => ({
  email,
  kits: [{ slug, name: slug, status }],
});

async function show(params: Record<string, string> = {}) {
  render(await VendorsPage({ searchParams: Promise.resolve(params) }));
}

const vendorRows = () =>
  within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("VendorsPage", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    requireMerqoTeamMock.mockReset().mockResolvedValue(undefined);
    listProductsMock.mockReset().mockResolvedValue([
      { slug: "qkit", name: "qkit" },
      { slug: "loopkit", name: "loopkit" },
    ]);
    listVendorGrantsMock
      .mockReset()
      .mockResolvedValue([
        grant("a@business.sg"),
        grant("nobody@business.sg", "loopkit", "waitlist"),
      ]);
    vendorIdsByEmailMock.mockReset().mockResolvedValue({
      "a@business.sg": ID,
    });
  });

  it("links by account id and prints an email with no account as text", async () => {
    await show();

    expect(screen.getByRole("link", { name: "a@business.sg" })).toHaveAttribute(
      "href",
      `/admin/vendors/${ID}`,
    );
    expect(screen.getByText("nobody@business.sg")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "nobody@business.sg" }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Revoke/ })).toHaveLength(2);
  });

  it("narrows by search, status and kit from the URL", async () => {
    await show({ q: "NOBODY", access: "waitlist", kit: "loopkit" });

    expect(vendorRows()).toHaveLength(1);
    expect(screen.getByText("nobody@business.sg")).toBeInTheDocument();
    expect(vendorIdsByEmailMock).toHaveBeenCalledWith(["nobody@business.sg"]);
  });

  it("pages the list and looks up ids for that page only", async () => {
    listVendorGrantsMock.mockResolvedValue(
      Array.from({ length: 27 }, (_, i) =>
        grant(`v${String(i).padStart(2, "0")}@business.sg`),
      ),
    );

    await show({ page: "2", kit: "qkit" });

    expect(vendorRows()).toHaveLength(2);
    expect(vendorIdsByEmailMock).toHaveBeenCalledWith([
      "v25@business.sg",
      "v26@business.sg",
    ]);
    expect(screen.getByRole("link", { name: /previous/i })).toHaveAttribute(
      "href",
      "/admin/vendors?kit=qkit",
    );
  });

  it.each([
    ["grants", listVendorGrantsMock],
    ["account ids", vendorIdsByEmailMock],
    ["products", listProductsMock],
  ])("shows an error, never an empty list, when %s fail", async (_, read) => {
    read.mockRejectedValue(new Error("down"));

    await show();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load vendors.",
    );
    expect(screen.queryByText("No vendors yet")).not.toBeInTheDocument();
  });

  it("keeps the kit filter in the retry link when products fail", async () => {
    listProductsMock.mockRejectedValue(new Error("down"));

    await show({ kit: "qkit" });

    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute(
      "href",
      "/admin/vendors?kit=qkit",
    );
  });

  it("keeps the grant form and founder slots", async () => {
    await show();

    expect(metadata.title).toBe("Vendors");
    expect(
      screen.getByRole("heading", { level: 1, name: "Vendors" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Grant a kit" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Founder slots left: 15 of 20\./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/has no Merqo account/)).not.toBeInTheDocument();
  });

  it("says why an email link landed on the list", async () => {
    await show({ "no-account": "1" });

    expect(
      screen.getByText(
        "That email has no Merqo account yet, so it has no page. Search for it below.",
      ),
    ).toBeInTheDocument();
  });

  it("checks staff access before reading vendors", async () => {
    requireMerqoTeamMock.mockRejectedValue(new Error("redirect"));

    await expect(show()).rejects.toThrow("redirect");
    expect(listVendorGrantsMock).not.toHaveBeenCalled();
  });
});
