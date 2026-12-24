import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

// The plan order writes run under Vitest, which can load the app's server
// modules; they run from here because this suite has the local Supabase.
test.describe("plan order writes over PostgREST", () => {
  // Intentional, conditional skip: no database outside the e2e-admin job.
  test.skip(
    process.env.MERQO_E2E_AUTH !== "1",
    "needs a local Supabase (set MERQO_E2E_AUTH=1)",
  );

  test("the filtered updates work", () => {
    test.setTimeout(120_000);
    const run = () =>
      execFileSync(
        process.execPath,
        ["node_modules/vitest/vitest.mjs", "run", "test/db/plan-orders-rest"],
        { stdio: "inherit" },
      );
    expect(run).not.toThrow();
  });
});
