// @vitest-environment jsdom
import AdminPrintJobsPage, { metadata } from "./page";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  requireMerqoTeamMock,
  listPushOnlyMock,
  getPrintJobsMock,
  vendorIdsByEmailMock,
} = vi.hoisted(() => ({
  vendorIdsByEmailMock: vi.fn(),
  requireMerqoTeamMock: vi.fn(),
  listPushOnlyMock: vi.fn(),
  getPrintJobsMock: vi.fn(),
}));

vi.mock("@/lib/team", () => ({ requireMerqoTeam: requireMerqoTeamMock }));
vi.mock("@/lib/admin", () => ({ vendorIdsByEmail: vendorIdsByEmailMock }));
vi.mock("@/lib/products", () => ({
  listPushOnlyProducts: listPushOnlyMock,
}));
vi.mock("@/lib/print-jobs-client", async (orig) => ({
  ...(await orig<typeof import("@/lib/print-jobs-client")>()),
  getPrintJobs: getPrintJobsMock,
}));

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

function job(over: Record<string, unknown>) {
  return {
    id: "j",
    vendorEmail: "v@biz.sg",
    status: "printed",
    sourceKit: "qkit",
    sourceRef: "ord-1",
    locationLabel: "Booth A",
    locationRef: null,
    printerName: "Zebra",
    failureReason: null,
    createdAt: ago(60 * 60 * 1000),
    sentAt: null,
    printedAt: null,
    requeuedAt: null,
    ...over,
  };
}

function ok(jobs: unknown[]) {
  return {
    ok: true,
    data: {
      jobs,
      counts: { queued: 1, sent: 2, printed: 3, failed: 4 },
      generatedAt: new Date().toISOString(),
    },
  };
}

async function renderPage(sp = {}) {
  render(await AdminPrintJobsPage({ searchParams: Promise.resolve(sp) }));
}

describe("AdminPrintJobsPage", () => {
  beforeEach(() => {
    requireMerqoTeamMock.mockReset().mockResolvedValue(undefined);
    listPushOnlyMock
      .mockReset()
      .mockResolvedValue([
        { slug: "printkit", app_url: "https://p.test", metrics_secret: "s" },
      ]);
    getPrintJobsMock.mockReset();
    vendorIdsByEmailMock.mockReset().mockResolvedValue({});
  });

  it("still lists jobs, as plain text, when the id lookup fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vendorIdsByEmailMock.mockRejectedValue(new Error("list users: down"));
    getPrintJobsMock.mockResolvedValue(ok([job({ id: "a" })]));
    await renderPage();

    expect(screen.getByText("v@biz.sg")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "v@biz.sg" })).toBeNull();
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain("@");
    log.mockRestore();
  });

  it("links vendors by account id from one lookup", async () => {
    vendorIdsByEmailMock.mockResolvedValue({ "v@biz.sg": "vendor-v" });
    getPrintJobsMock.mockResolvedValue(
      ok([job({ id: "a" }), job({ id: "b", vendorEmail: "x@biz.sg" })]),
    );
    await renderPage();

    expect(vendorIdsByEmailMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "v@biz.sg" })).toHaveAttribute(
      "href",
      "/admin/vendors/vendor-v",
    );
    expect(screen.getByText("x@biz.sg")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "x@biz.sg" })).toBeNull();
  });

  it("uses the shared staff page width", async () => {
    await renderPage();
    expect(screen.getByRole("main")).toHaveClass("max-w-screen-2xl");
  });

  it("sets the title and renders rows and counts", async () => {
    getPrintJobsMock.mockResolvedValue(
      ok([
        job({ id: "a", status: "failed", failureReason: "Out of paper" }),
        job({
          id: "b",
          locationLabel: null,
          locationRef: "loc-9",
          vendorEmail: "x@biz.sg",
        }),
      ]),
    );
    await renderPage({ status: "failed", email: "v@biz.sg" });

    expect(metadata.title).toBe("Print jobs");
    expect(screen.getByText("Out of paper")).toBeInTheDocument();
    expect(screen.getByText("loc-9 (unrouted)")).toBeInTheDocument();
    expect(screen.getByText("Failed (24h)")).toBeInTheDocument();
    expect(getPrintJobsMock.mock.calls[0][1]).toEqual({
      status: "failed",
      email: "v@biz.sg",
      limit: 100,
    });
  });

  it("highlights stuck queued and sent rows only", async () => {
    getPrintJobsMock.mockResolvedValue(
      ok([
        job({ id: "a", status: "queued", createdAt: ago(10 * 60 * 1000) }),
        job({
          id: "b",
          status: "sent",
          createdAt: ago(10 * 60 * 1000),
          sentAt: ago(9 * 60 * 1000),
        }),
        job({ id: "c", status: "queued", createdAt: ago(60 * 1000) }),
        job({ id: "d", status: "printed", printedAt: ago(1000) }),
      ]),
    );
    await renderPage();
    expect(screen.getAllByText("Stuck")).toHaveLength(2);
  });

  it("shows the error state with the reason", async () => {
    getPrintJobsMock.mockResolvedValue({
      ok: false,
      reason: "PrintKit app URL or metrics secret is missing",
    });
    await renderPage();
    expect(
      screen.getByText("Couldn't load print jobs from printkit"),
    ).toBeInTheDocument();
    expect(screen.getByText(/metrics secret is missing/)).toBeInTheDocument();
  });

  it("shows a friendly message for an unknown vendor email", async () => {
    getPrintJobsMock.mockResolvedValue({
      ok: false,
      kind: "not_found",
      reason: "No vendor found for that email",
    });
    await renderPage({ email: "nobody@biz.sg" });
    expect(
      screen.getByText("No vendor found for that email"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Couldn't load print jobs from printkit"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("vendor@business.sg"),
    ).toBeInTheDocument();
  });

  it("rejects an invalid email without calling printkit", async () => {
    await renderPage({ email: "not-an-email" });
    expect(screen.getByText("Enter a valid email")).toBeInTheDocument();
    expect(getPrintJobsMock).not.toHaveBeenCalled();
  });

  it("shows the empty state", async () => {
    getPrintJobsMock.mockResolvedValue(ok([]));
    await renderPage();
    expect(screen.getByText("No print jobs match")).toBeInTheDocument();
  });
});

describe("AdminPrintJobsPage paging", () => {
  beforeEach(() => {
    requireMerqoTeamMock.mockReset().mockResolvedValue(undefined);
    listPushOnlyMock.mockReset().mockResolvedValue([]);
    getPrintJobsMock.mockReset();
    vendorIdsByEmailMock.mockReset().mockResolvedValue({});
  });

  it("shows 20 jobs per page and humanizes the source", async () => {
    getPrintJobsMock.mockResolvedValue(
      ok(
        Array.from({ length: 25 }, (_, i) =>
          job({
            id: `j${i}`,
            printerName: `Printer ${i + 1}`,
            sourceRef: "receipt-123",
          }),
        ),
      ),
    );
    await renderPage();
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    expect(screen.queryByText("Printer 21")).toBeNull();
    expect(screen.getAllByText("QKit · Customer receipt")).toHaveLength(20);
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Printer 21")).toBeInTheDocument();
  });
});
