// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { VendorActivityCard } from "./vendor-activity-card";

const now = Date.parse("2026-11-15T00:00:00Z");

describe("VendorActivityCard", () => {
  it("shows metrics for an active kit", () => {
    render(
      <VendorActivityCard
        slug="printkit"
        now={now}
        result={{
          ok: true,
          slug: "printkit",
          data: {
            active: true,
            plan: null,
            status: "healthy",
            metrics: [{ label: "Printers", value: "2" }],
            lastActivityAt: "2026-11-14T00:00:00.000Z",
          },
        }}
      />,
    );
    expect(screen.getByText("printkit")).toBeInTheDocument();
    expect(screen.getByText("Printers")).toBeInTheDocument();
  });

  it("says there is no activity yet when the kit reports an inactive vendor", () => {
    render(
      <VendorActivityCard
        slug="printkit"
        now={now}
        result={{
          ok: true,
          slug: "printkit",
          data: {
            active: false,
            plan: null,
            status: null,
            metrics: [],
            lastActivityAt: null,
          },
        }}
      />,
    );
    expect(screen.getByText("printkit")).toBeInTheDocument();
    expect(screen.getByText("No activity yet")).toBeInTheDocument();
  });

  it("names the kit when its activity could not be loaded", () => {
    render(
      <VendorActivityCard
        slug="printkit"
        now={now}
        result={{ ok: false, slug: "printkit" }}
      />,
    );
    expect(
      screen.getByText("Couldn't load activity from printkit"),
    ).toBeInTheDocument();
  });
});
