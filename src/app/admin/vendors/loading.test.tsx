// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import VendorsLoading from "./loading";

describe("VendorsLoading", () => {
  it("renders a busy skeleton at the shared admin page width", () => {
    const { container } = render(<VendorsLoading />);
    expect(
      container.querySelector("main.max-w-screen-2xl"),
    ).toBeInTheDocument();
  });
});
