// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import AdminLoading from "./loading";

describe("AdminLoading", () => {
  it("is a neutral skeleton at the shared width, naming no page", () => {
    const { container } = render(<AdminLoading />);
    expect(screen.getByRole("status")).toHaveClass("max-w-screen-2xl");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent("Overview");
  });
});
