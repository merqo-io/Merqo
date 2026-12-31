import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";

vi.spyOn(console, "warn").mockImplementation(() => {});

describe("GET /api/health", () => {
  it("answers 200 with only a status and timestamp", async () => {
    const response = await GET(new NextRequest("http://localhost/api/health"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      timestamp: expect.any(String),
    });
  });
});
