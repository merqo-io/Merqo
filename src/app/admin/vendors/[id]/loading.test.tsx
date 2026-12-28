// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import VendorLoading from "./loading";

describe("VendorLoading", () => {
  it("renders a busy skeleton at the shared admin page width", () => {
    const { container } = render(<VendorLoading />);
    expect(
      container.querySelector("main.max-w-screen-2xl"),
    ).toBeInTheDocument();
  });
});
