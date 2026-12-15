// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import DashboardLoading from "./loading";

describe("DashboardLoading", () => {
  it("uses the same full width as the page", () => {
    const { container } = render(<DashboardLoading />);
    expect(container.querySelector("div.w-full")).toBeInTheDocument();
  });
});
