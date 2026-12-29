import { fireEvent } from "@testing-library/react";
import { vi } from "vitest";

/**
 * jsdom has no animations, so a closing dialog is gone at once. This gives
 * Radix an exit animation to wait for, which keeps the dialog on screen while
 * it closes, as a browser does.
 */
export function holdDialogsWhileClosing(): void {
  vi.stubGlobal("CSS", { escape: (value: string) => value });
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
    const style = real(element, pseudo);
    if (!element.hasAttribute("data-state")) return style;
    return new Proxy(style, {
      get(target, property) {
        if (property === "animationName") {
          return element.getAttribute("data-state") === "closed"
            ? "exit"
            : "enter";
        }
        const value: unknown = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  });
}

/** Ends every exit animation, so the closing dialogs leave the page. */
export function finishClosing(): void {
  for (const element of document.querySelectorAll('[data-state="closed"]')) {
    const event = new Event("animationend", { bubbles: true });
    Object.defineProperty(event, "animationName", { value: "exit" });
    fireEvent(element, event);
  }
}
