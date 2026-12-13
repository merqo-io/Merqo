import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findPageWidthViolations } from "@merqo/ui";
import { describe, expect, it } from "vitest";

const ROOT = __dirname;

function pageFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pageFiles(path);
    return entry.name === "page.tsx" || entry.name === "loading.tsx"
      ? [path]
      : [];
  });
}

describe("dashboard page widths", () => {
  const files = pageFiles(ROOT);

  it("finds the dashboard page and loading files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files.map((f) => [f.slice(ROOT.length + 1).replace(/\\/g, "/"), f]))(
    "%s uses PageContainer instead of a literal max-w-* class",
    (_name, file) => {
      expect(findPageWidthViolations(readFileSync(file, "utf8"))).toEqual([]);
    },
  );
});
