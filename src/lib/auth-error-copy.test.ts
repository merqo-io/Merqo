import { afterEach, describe, expect, it, vi } from "vitest";
import { authErrorCopy, isAlreadyRegistered } from "./auth-error-copy";

describe("isAlreadyRegistered", () => {
  it("matches the message, a code-only error and 'already exists'", () => {
    expect(isAlreadyRegistered({ message: "User already registered" })).toBe(
      true,
    );
    expect(isAlreadyRegistered({ code: "user_already_exists" })).toBe(true);
    expect(isAlreadyRegistered({ code: "email_exists" })).toBe(true);
    expect(isAlreadyRegistered({ message: "Email already exists" })).toBe(true);
  });

  it("does not match other errors", () => {
    expect(isAlreadyRegistered({ message: "Invalid login credentials" })).toBe(
      false,
    );
    expect(isAlreadyRegistered({})).toBe(false);
  });
});

describe("authErrorCopy", () => {
  afterEach(() => vi.restoreAllMocks());

  it("maps invalid credentials", () => {
    expect(authErrorCopy("Invalid login credentials", "x")).toBe(
      "Email or password is wrong. Try again or reset your password.",
    );
  });

  it("maps rate limits", () => {
    expect(authErrorCopy("email rate limit exceeded", "x")).toBe(
      "Too many attempts. Wait a minute and try again.",
    );
  });

  it("maps weak_password by code without logging it as unmapped", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      authErrorCopy(
        "Password should be at least 8 characters.",
        "x",
        "weak_password",
        ["length"],
      ),
    ).toBe("Password is too short. Use at least 8 characters.");
    expect(spy).not.toHaveBeenCalled();
  });

  it("maps weak-password messages without a code", () => {
    expect(
      authErrorCopy("Password should be at least 6 characters.", "x"),
    ).toBe("Password is too short. Use at least 6 characters.");
  });

  it("uses neutral copy for already-registered emails", () => {
    expect(authErrorCopy("User already registered", "x")).toBe(
      "Check your email to continue.",
    );
  });

  it("maps same-password and rate-limit phrases", () => {
    expect(
      authErrorCopy(
        "New password should be different from the old password.",
        "x",
      ),
    ).toBe("Pick a password you are not using now.");
    expect(authErrorCopy("Too many requests", "x")).toBe(
      "Too many attempts. Wait a minute and try again.",
    );
  });

  it("does not map loose look-alike messages", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(authErrorCopy("weak signal", "fb")).toBe("fb");
    expect(authErrorCopy("too many rows returned", "fb")).toBe("fb");
    expect(authErrorCopy("the same as the old config", "fb")).toBe("fb");
  });

  it("falls back and logs only a tag and code, never the message", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      authErrorCopy(
        "failed for jo@example.com",
        "Could not save. Try again.",
        "unexpected_failure",
      ),
    ).toBe("Could not save. Try again.");
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).not.toContain("jo@example.com");
    expect(logged).not.toContain("failed for");
    expect(logged).toContain("unexpected_failure");
  });

  it("falls back when there is no message", () => {
    expect(authErrorCopy(null, "Could not save. Try again.")).toBe(
      "Could not save. Try again.",
    );
  });
});
