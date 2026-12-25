import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

// The reminder claim runs under Vitest, which can load the app's server
// modules; it runs from here because this suite has the local Supabase.
test.describe("renewal reminder claim over PostgREST", () => {
  // Intentional, conditional skip: no database outside the e2e-admin job.
  test.skip(
    process.env.MERQO_E2E_AUTH !== "1",
    "needs a local Supabase (set MERQO_E2E_AUTH=1)",
  );

  test("claim and release work", () => {
    test.setTimeout(120_000);
    const run = () =>
      execFileSync(
        process.execPath,
        [
          "node_modules/vitest/vitest.mjs",
          "run",
          "test/db/plan-renewal-reminder-rest",
        ],
        { stdio: "inherit" },
      );
    expect(run).not.toThrow();
  });
});
