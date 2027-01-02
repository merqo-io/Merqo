import "@testing-library/jest-dom/vitest";

// jsdom lacks the layout APIs Radix Switch and Select call on mount and open.
if (typeof window !== "undefined") {
  window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};

  const { configure } = await import("@testing-library/react");
  configure({ asyncUtilTimeout: 10000 });
}
