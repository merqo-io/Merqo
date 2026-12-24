import { describe, it, expect } from "vitest";
import { merqoButtonSchema } from "./merqo-button";

const parse = (url: string, text = "Open") =>
  merqoButtonSchema.safeParse({ text, url });

describe("merqoButtonSchema", () => {
  it.each([
    "https://merqo.io",
    "https://www.merqo.io/profile",
    "https://stockkit-staging.merqo.io/dashboard?tab=low",
    "https://STOCKKIT.MERQO.IO/dashboard",
  ])("accepts %s", (url) => {
    expect(parse(url).success).toBe(true);
  });

  it.each([
    "http://merqo.io",
    "tg://resolve?domain=merqo",
    "/dashboard",
    "not a url",
    "https://merqo.io.evil.com",
    "https://evilmerqo.io",
    "https://evil.com/merqo.io",
    "https://evil.com?u=.merqo.io",
    "https://user@merqo.io",
    "https://user:pass@www.merqo.io",
    "https://merqo.io@evil.com",
  ])("rejects %s", (url) => {
    expect(parse(url).success).toBe(false);
  });

  it("returns the URL as parsed, so backslashes cannot name another host", () => {
    expect(parse("https://merqo.io\\@evil.com").data?.url).toBe(
      "https://merqo.io/@evil.com",
    );
  });

  it("rejects an empty or over-long label and an over-long URL", () => {
    expect(parse("https://merqo.io", "").success).toBe(false);
    expect(parse("https://merqo.io", "x".repeat(41)).success).toBe(false);
    expect(parse(`https://merqo.io/${"x".repeat(2048)}`).success).toBe(false);
  });
});
