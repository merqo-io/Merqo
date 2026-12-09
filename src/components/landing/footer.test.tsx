// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Footer } from "./footer";

describe("Footer", () => {
  it("renders the wordmark, tagline, copyright line, and sign-in link matching QKit's single-row layout", () => {
    render(<Footer />);

    expect(screen.getByRole("link", { name: "merqo home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(
      screen.getByText("Simple tools for Singapore’s small sellers."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`© ${new Date().getFullYear()} merqo`),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in →" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("links to the Terms and Privacy pages", () => {
    render(<Footer />);
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute(
      "href",
      "/legal/terms",
    );
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      "/legal/privacy",
    );
  });

  it("links to the FAQ page", () => {
    render(<Footer />);
    expect(screen.getByRole("link", { name: "FAQ" })).toHaveAttribute(
      "href",
      "/faq",
    );
  });

  it("links to the About page", () => {
    render(<Footer />);
    expect(screen.getByRole("link", { name: "About" })).toHaveAttribute(
      "href",
      "/about",
    );
  });

  it("reserves BackToTop space only when asked", () => {
    const { container, rerender } = render(<Footer />);
    expect(container.querySelector("footer > div")?.className).not.toContain(
      "pr-20",
    );
    rerender(<Footer reserveBackToTop />);
    expect(container.querySelector("footer > div")?.className).toContain(
      "pr-20",
    );
  });
});
