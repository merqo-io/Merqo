// @vitest-environment jsdom
import { expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ShowMoreList } from "./show-more-list";

const items = ["a", "b", "c", "d", "e"].map((t) => <li key={t}>{t}</li>);

it("shows only the limit and expands to the rest", () => {
  render(
    <ShowMoreList as="ul" limit={3}>
      {items}
    </ShowMoreList>,
  );
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Show 2 more" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(5);
  fireEvent.click(screen.getByRole("button", { name: "Show fewer" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
});

it("renders no toggle when everything fits", () => {
  render(
    <ShowMoreList as="ul" limit={5}>
      {items}
    </ShowMoreList>,
  );
  expect(screen.queryByRole("button")).toBeNull();
});
