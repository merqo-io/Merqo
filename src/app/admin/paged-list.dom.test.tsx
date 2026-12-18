// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { PagedList } from "./paged-list";

function rows(n: number) {
  return Array.from({ length: n }, (_, i) => <li key={i}>row {i + 1}</li>);
}

describe("PagedList", () => {
  it("shows no pager when everything fits on one page", () => {
    render(<PagedList pageSize={3}>{rows(3)}</PagedList>);
    expect(screen.queryByRole("navigation", { name: "Pagination" })).toBeNull();
    expect(screen.getByText("row 3")).toBeInTheDocument();
  });

  it("splits rows across pages and steps with next and previous", () => {
    render(<PagedList pageSize={2}>{rows(5)}</PagedList>);
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(screen.queryByText("row 3")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("row 3")).toBeInTheDocument();
    expect(screen.queryByText("row 1")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    expect(screen.getByText("row 1")).toBeInTheDocument();
  });
});
