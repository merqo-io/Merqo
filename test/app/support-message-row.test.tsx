// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SupportMessageRow } from "@/app/admin/support-message-row";
import type { OpenSupportMessage } from "@/lib/support";

vi.mock("@/app/admin/actions", () => ({
  resolveSupportMessageAction: vi.fn(),
}));

const BASE: OpenSupportMessage = {
  id: "m1",
  email: "vendor@example.com",
  kit_slug: "paykit",
  category: "payment",
  body: "My QR isn't generating.",
  created_at: "2026-07-23T00:00:00.000Z",
};

describe("SupportMessageRow", () => {
  it("renders the kit slug, category, and body for a kit-specific message", () => {
    render(<SupportMessageRow message={BASE} />);
    expect(screen.getByText("paykit", { exact: false })).toBeInTheDocument();
    expect(
      screen.getByText(/payment, my qr isn't generating\./i),
    ).toBeInTheDocument();
  });

  it("renders 'merqo' for a hub-level message with a null kit_slug", () => {
    render(<SupportMessageRow message={{ ...BASE, kit_slug: null }} />);
    expect(screen.getByText("merqo", { exact: false })).toBeInTheDocument();
  });

  it("offers to resolve the message and leaves the sender to its row title", () => {
    render(<SupportMessageRow message={BASE} />);
    expect(screen.getByRole("button", { name: "Resolve" })).toBeInTheDocument();
    expect(screen.queryByText("vendor@example.com")).not.toBeInTheDocument();
  });
});
