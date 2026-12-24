// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const search = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.value),
}));
const resetPasswordForEmail = vi.hoisted(() => vi.fn());
const signUp = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { resetPasswordForEmail, signUp } }),
}));
vi.mock("@/app/actions/auth", () => ({
  signInWithPasswordAction: vi.fn(),
}));
import { signInWithPasswordAction } from "@/app/actions/auth";
import { LoginClient } from "./login-client";

const LoginPage = () => <LoginClient signupEnabled />;

// Decorations follow the calendar, so the clock is pinned: ORDINARY_DAY by
// default, CHRISTMAS_DAY where a run is wanted.
const ORDINARY_DAY = new Date("2027-04-15T04:00:00Z");
const CHRISTMAS_DAY = new Date("2026-12-10T04:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(ORDINARY_DAY);
});

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  search.value = "";
});

it("shows the expired-link message for ?error=link", () => {
  search.value = "error=link";
  render(<LoginPage />);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "That link is invalid or has expired. Request a new one.",
  );
});

it("shows no error by default", () => {
  render(<LoginPage />);
  expect(screen.queryByRole("alert")).toBeNull();
});

const tap = (user: ReturnType<typeof userEvent.setup>, target: HTMLElement) =>
  user.pointer({ keys: "[TouchA]", target });

it("switches between sign-in and sign-up by touch from the shell footer", async () => {
  const user = userEvent.setup();
  render(<LoginPage />);
  expect(
    screen.getByRole("heading", { level: 1, name: "Welcome back" }),
  ).toBeInTheDocument();
  await tap(user, screen.getByRole("button", { name: "Create an account" }));
  expect(
    screen.getByRole("heading", { level: 1, name: "Create your account" }),
  ).toBeInTheDocument();
  await tap(user, screen.getByRole("button", { name: "Sign in" }));
  expect(
    screen.getByRole("heading", { level: 1, name: "Welcome back" }),
  ).toBeInTheDocument();
});

it("shows the password hint only in sign-up mode and opens it by touch", async () => {
  const user = userEvent.setup();
  render(<LoginPage />);
  expect(
    screen.queryByRole("button", { name: "Password requirements" }),
  ).toBeNull();
  await tap(user, screen.getByRole("button", { name: "Create an account" }));
  await tap(
    user,
    screen.getByRole("button", { name: "Password requirements" }),
  );
  expect(
    await screen.findByText(/Use at least 8 characters/),
  ).toBeInTheDocument();
});

it("confirms a reset link with an inline notice", async () => {
  resetPasswordForEmail.mockResolvedValue({ error: null });
  const user = userEvent.setup();
  render(<LoginPage />);
  await user.type(screen.getByLabelText("Email"), "a@business.sg");
  await tap(user, screen.getByRole("button", { name: "Forgot password?" }));
  expect(await screen.findByRole("status")).toHaveTextContent("a@business.sg");
});

it("offers no sign-up when signups are hidden, even with ?mode=signup", () => {
  search.value = "mode=signup";
  render(<LoginClient signupEnabled={false} />);
  expect(
    screen.queryByRole("button", { name: "Create an account" }),
  ).toBeNull();
  expect(
    screen.getByRole("heading", { level: 1, name: "Welcome back" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Forgot password?" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
});

it("keeps the placeholders the e2e sign-in depends on", () => {
  render(<LoginPage />);
  expect(screen.getByPlaceholderText("you@business.sg")).toBeInTheDocument();
  expect(screen.getByPlaceholderText("••••••••")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
});

it("treats a duplicate signup like a fresh one by code alone", async () => {
  signUp.mockResolvedValue({
    data: { session: null },
    error: { code: "user_already_exists" },
  });
  const user = userEvent.setup();
  render(<LoginPage />);
  await tap(user, screen.getByRole("button", { name: "Create an account" }));
  await user.type(screen.getByLabelText("Email"), "a@business.sg");
  await user.type(screen.getByPlaceholderText("••••••••"), "secure-password");
  await tap(user, screen.getByRole("button", { name: "Create account" }));
  expect(await screen.findByText(/a@business\.sg/)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();
});

async function submitSignIn(user: ReturnType<typeof userEvent.setup>) {
  render(<LoginPage />);
  await user.type(screen.getByLabelText("Email"), "a@business.sg");
  await user.type(screen.getByPlaceholderText("••••••••"), "wrong-password");
  await tap(user, screen.getByRole("button", { name: "Sign in" }));
}

it("shows the wrong-password copy without the provider text", async () => {
  vi.mocked(signInWithPasswordAction).mockResolvedValue({
    error: "Invalid login credentials",
  });
  await submitSignIn(userEvent.setup());
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Email or password is wrong. Try again or reset your password.",
  );
});

it("shows the rate-limit copy for a 429 from the provider", async () => {
  signUp.mockResolvedValue({
    data: { session: null },
    error: { status: 429, code: "over_request_rate_limit", message: "rate" },
  });
  const user = userEvent.setup();
  render(<LoginPage />);
  await tap(user, screen.getByRole("button", { name: "Create an account" }));
  await user.type(screen.getByLabelText("Email"), "a@business.sg");
  await user.type(screen.getByPlaceholderText("••••••••"), "secure-password");
  await tap(user, screen.getByRole("button", { name: "Create account" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Too many attempts. Wait a minute and try again.",
  );
});

it("shows the network copy when sign-in cannot reach the server", async () => {
  vi.mocked(signInWithPasswordAction).mockResolvedValue({
    error: "Failed to fetch",
  });
  await submitSignIn(userEvent.setup());
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Check your connection and try again.",
  );
});

it("logs only the code for an unmapped error and shows the fallback", async () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(signInWithPasswordAction).mockResolvedValue({
    error: "secret@business.sg exploded",
  });
  await submitSignIn(userEvent.setup());
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Could not sign in. Try again.",
  );
  expect(screen.queryByText(/exploded/)).toBeNull();
  expect(spy).toHaveBeenCalledWith("auth error (unmapped)", {
    code: "unknown",
  });
  expect(JSON.stringify(spy.mock.calls)).not.toContain("secret@");
  spy.mockRestore();
});

describe("LoginPage festive decorations", () => {
  // jsdom has no matchMedia, which the strip inside FestiveLoginDecoration
  // reads to size itself.
  beforeEach(() => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: false })),
    );
    vi.setSystemTime(CHRISTMAS_DAY);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("decorates the page, the card corner and the wordmark during a run", () => {
    const { container } = render(<LoginPage />);

    expect(
      container.querySelector('[data-festive="login"]'),
    ).toBeInTheDocument();
    const motifs = container.querySelectorAll(".festive-beside");
    expect(motifs).toHaveLength(1);
    const corner = screen.getByRole("heading", { level: 1 }).parentElement!
      .firstElementChild!;
    expect(corner.querySelector("svg")).not.toBeNull();
  });

  it("renders nothing festive outside a run", () => {
    vi.setSystemTime(ORDINARY_DAY);
    const { container } = render(<LoginPage />);

    expect(
      container.querySelector("[data-festive], .festive-beside"),
    ).toBeNull();
  });
});
