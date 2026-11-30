import { afterEach, describe, expect, it, vi } from "vitest";
import { signupEnabled } from "./signup-enabled";

afterEach(() => vi.unstubAllEnvs());

describe("signupEnabled", () => {
  it("is off on preview deployments", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(signupEnabled()).toBe(false);
  });

  it("is on in production", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(signupEnabled()).toBe(true);
  });

  it("is on when VERCEL_ENV is unset (local dev)", () => {
    vi.stubEnv("VERCEL_ENV", "");
    expect(signupEnabled()).toBe(true);
  });
});
