// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { ADMIN_MAIN } from "@merqo/ui";
import TeamLoading from "./loading";

describe("TeamLoading", () => {
  it("uses the shared admin width, like the real page", () => {
    const { container } = render(<TeamLoading />);
    expect(container.querySelector("main")).toHaveClass(
      ...ADMIN_MAIN.split(" "),
    );
  });

  it("lays the member placeholders out in the page's grid", () => {
    const { container } = render(<TeamLoading />);
    expect(container.querySelector("ul")).toHaveClass(
      "grid",
      "grid-cols-1",
      "md:grid-cols-2",
      "xl:grid-cols-3",
    );
  });
});
