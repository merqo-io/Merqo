import { describe, expect, it } from "vitest";
import { isLocalSupabaseUrl } from "./local-only";

describe("isLocalSupabaseUrl", () => {
  it.each(["http://127.0.0.1:54321", "http://localhost:54321"])(
    "allows %s",
    (url) => expect(isLocalSupabaseUrl(url)).toBe(true),
  );

  it.each([
    undefined,
    "",
    "not a url",
    "https://abc.supabase.co",
    "https://localhost.example.com",
    "https://127.0.0.1.example.com",
    "https://localhost@abc.supabase.co",
  ])("refuses %s", (url) => expect(isLocalSupabaseUrl(url)).toBe(false));
});
