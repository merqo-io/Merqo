import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withLogging } from "@/lib/with-logging";

const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
const error = vi.spyOn(console, "error").mockImplementation(() => {});

afterEach(() => vi.clearAllMocks());

describe("withLogging", () => {
  it("passes the response and context through, logging no query or headers", async () => {
    const response = new Response(null, { status: 201 });
    const handler = vi.fn().mockResolvedValue(response);
    const context = { params: Promise.resolve({ id: "item" }) };
    const request = new NextRequest(
      "https://test.invalid/api/x?token=private",
      {
        headers: { "x-request-id": "trace", authorization: "Bearer private" },
      },
    );

    expect(await withLogging(handler)(request, context)).toBe(response);
    expect(handler).toHaveBeenCalledWith(request, context);
    expect(warn.mock.calls).toEqual([
      [
        "route",
        {
          method: "GET",
          path: "/api/x",
          status: 201,
          durationMs: expect.any(Number),
          requestId: "trace",
        },
      ],
    ]);
  });

  it("logs a 500 and rethrows when the handler throws", async () => {
    const failure = new Error("private");
    const handler = withLogging(async () => {
      throw failure;
    });

    await expect(
      handler(new NextRequest("https://test.invalid/api/x")),
    ).rejects.toBe(failure);
    expect(error).toHaveBeenCalledWith("route", {
      method: "GET",
      path: "/api/x",
      status: 500,
      durationMs: expect.any(Number),
      requestId: expect.any(String),
    });
  });
});
