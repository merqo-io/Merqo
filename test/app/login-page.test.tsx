// @vitest-environment jsdom
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const signInWithOAuth = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { signInWithOAuth: (...a: unknown[]) => signInWithOAuth(...a) },
  }),
}));

import LoginPage from "@/app/login/page";

// An ordinary date, so no festive decoration depends on when this runs.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-04-15T04:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("LoginPage — Google sign-in", () => {
  it("requests an English-locale OAuth consent screen", async () => {
    signInWithOAuth.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.click(
      screen.getByRole("button", { name: /continue with google/i }),
    );

    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: expect.objectContaining({ queryParams: { hl: "en" } }),
    });
  });

  it("shows plain copy instead of the raw error when the provider call fails early", async () => {
    signInWithOAuth.mockResolvedValue({ error: { message: "boom" } });
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.click(
      screen.getByRole("button", { name: /continue with google/i }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not sign in with Google. Try again.",
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent("boom");
  });
});

it("recovers after a rejected OAuth request", async () => {
  signInWithOAuth.mockRejectedValueOnce(new Error("offline"));
  render(<LoginPage />);
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: /continue with google/i }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Could not sign in with Google. Try again.",
  );
  expect(
    screen.getByRole("button", { name: /continue with google/i }),
  ).toBeEnabled();
});
