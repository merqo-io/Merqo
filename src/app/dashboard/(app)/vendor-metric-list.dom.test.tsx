// @vitest-environment jsdom
import { expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { VendorMetricList } from "./vendor-metric-list";
import type { VendorMetricsResult } from "@/lib/vendor-metrics-client";

const metrics = ["a", "b", "c", "d", "e"].map((k) => ({
  key: k,
  label: `Label ${k}`,
  value: k,
}));
const result = {
  ok: true,
  slug: "qkit",
  data: { metrics, generated_at: "2026-12-19T00:00:00Z" },
} as unknown as VendorMetricsResult;

it("shows three supporting metrics and reveals the rest on demand", () => {
  render(<VendorMetricList result={result} now={Date.now()} />);
  expect(screen.queryByText("Label e")).toBeNull();
  expect(screen.getByText("Label d")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show 1 more" }));
  expect(screen.getByText("Label e")).toBeInTheDocument();
});
