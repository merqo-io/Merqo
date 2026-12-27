// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import AdminLoading from "./loading";

describe("AdminOverviewLoading", () => {
  it("renders the shared overview skeleton at the shared width", () => {
    const { container } = render(<AdminLoading />);
    expect(screen.getAllByRole("status")).not.toHaveLength(0);
    expect(container.querySelector(".max-w-screen-2xl")).toBeInTheDocument();
  });
});
