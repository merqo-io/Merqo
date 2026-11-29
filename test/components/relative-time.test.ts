import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe("relative timestamps", () => {
  it("only render through the client wrapper, never the package's server Timestamp", () => {
    const offenders = sourceFiles("src").filter((path) => {
      if (path.endsWith("relative-time.tsx")) return false;
      const source = readFileSync(path, "utf8");
      return /import\s*\{[^}]*\bTimestamp\b[^}]*\}\s*from\s*"@merqo\/ui"/.test(
        source,
      );
    });
    expect(offenders).toEqual([]);
  });
});
