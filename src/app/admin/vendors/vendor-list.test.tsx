// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect } from "vitest";
import { VendorList } from "./vendor-list";

describe("VendorList empty state", () => {
  it("explains where vendors show up when there are none", () => {
    render(<VendorList vendorIds={{}} grants={[]} products={[]} />);
    expect(
      screen.getByText("No vendors yet. Approved requests show up here."),
    ).toBeInTheDocument();
  });

  it("says no vendors match when filters exclude every vendor", () => {
    render(
      <VendorList
        vendorIds={{}}
        grants={[
          {
            email: "a@business.sg",
            kits: [{ slug: "qkit", name: "qkit", status: "active" }],
          },
        ]}
        products={[{ slug: "qkit", name: "qkit" }]}
      />,
    );
    fireEvent.change(screen.getByLabelText("Search by email"), {
      target: { value: "zzz" },
    });
    expect(
      screen.getByText("No vendors match these filters."),
    ).toBeInTheDocument();
  });
});

describe("VendorList search", () => {
  it("clears the filter with a touch tap on the clear button", async () => {
    const user = userEvent.setup();
    render(
      <VendorList
        vendorIds={{}}
        grants={[
          {
            email: "a@business.sg",
            kits: [{ slug: "qkit", name: "qkit", status: "active" }],
          },
        ]}
        products={[{ slug: "qkit", name: "qkit" }]}
      />,
    );
    const input = screen.getByLabelText("Search by email");
    await user.type(input, "zzz");
    expect(
      screen.getByText("No vendors match these filters."),
    ).toBeInTheDocument();
    await user.pointer({
      keys: "[TouchA]",
      target: screen.getByRole("button", { name: "Clear search" }),
    });
    expect(input).toHaveValue("");
    expect(screen.getByText("a@business.sg")).toBeInTheDocument();
  });
});

describe("VendorList paging", () => {
  const many = Array.from({ length: 45 }, (_, i) => ({
    email: `v${String(i + 1).padStart(2, "0")}@business.sg`,
    kits: [{ slug: "qkit", name: "qkit", status: "active" as const }],
  }));

  it("shows 20 vendors per page and steps through the rest", () => {
    render(
      <VendorList
        vendorIds={{}}
        grants={many}
        products={[{ slug: "qkit", name: "qkit" }]}
      />,
    );
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(screen.getByText("v20@business.sg")).toBeInTheDocument();
    expect(screen.queryByText("v21@business.sg")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("v21@business.sg")).toBeInTheDocument();
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
  });

  it("returns to the first page when the search changes", () => {
    render(
      <VendorList
        vendorIds={{}}
        grants={many}
        products={[{ slug: "qkit", name: "qkit" }]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    fireEvent.change(screen.getByLabelText("Search by email"), {
      target: { value: "v" },
    });
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(screen.getByText("v01@business.sg")).toBeInTheDocument();
  });
});

describe("VendorList vendor pages", () => {
  const grants = ["a@business.sg", "nobody@business.sg"].map((email) => ({
    email,
    kits: [{ slug: "qkit", name: "qkit", status: "active" as const }],
  }));

  it("links by account id and prints an email with no account as text", () => {
    render(
      <VendorList
        vendorIds={{ "a@business.sg": "22222222-2222-4222-8222-222222222222" }}
        grants={grants}
        products={[{ slug: "qkit", name: "qkit" }]}
      />,
    );

    expect(screen.getByRole("link", { name: "a@business.sg" })).toHaveAttribute(
      "href",
      "/admin/vendors/22222222-2222-4222-8222-222222222222",
    );
    expect(screen.getByText("nobody@business.sg")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "nobody@business.sg" }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /revoke/i })).toHaveLength(2);
  });
});
