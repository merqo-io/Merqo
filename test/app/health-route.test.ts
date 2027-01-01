import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { withLogging } from "@/lib/with-logging";

const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
const error = vi.spyOn(console, "error").mockImplementation(() => {});
const url = "http://localhost/api/health?token=private";

describe("GET /api/health", () => {
  it("answers 200 and logs no query or headers", async () => {
    const headers = { "x-request-id": "trace", authorization: "private" };
    const response = await GET(new NextRequest(url, { headers }));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ status: "ok", timestamp: expect.any(String) });
    const entry = { method: "GET", path: "/api/health", requestId: "trace" };
    const timing = { status: 200, durationMs: expect.any(Number) };
    expect(warn.mock.calls).toEqual([["route", { ...entry, ...timing }]]);
  });

  it("logs a 500 and rethrows when a wrapped handler throws", async () => {
    const failure = new Error("private");
    const handler = withLogging(() => Promise.reject(failure));

    await expect(handler(new NextRequest(url))).rejects.toBe(failure);
    const logged = expect.objectContaining({ status: 500 });
    expect(error).toHaveBeenCalledWith("route", logged);
  });
});
