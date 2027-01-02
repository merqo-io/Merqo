import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Test workers: 4 on GitHub Actions only; CI is also set by local gate runs, which should stay at 2.
export default defineConfig({
  envDir: false,
  test: {
    maxWorkers: process.env.GITHUB_ACTIONS ? 4 : 2,
    environment: "node",
    globals: true,
    testTimeout: 30000,
    setupFiles: ["./test/setup.ts"],
    // @merqo/ui imports extensionless `next/server` and `@supabase/ssr`; inlining
    // lets Vite resolve them and lets vi.mock reach the shared modules.
    server: { deps: { inline: [/@merqo\/ui/] } },
    include: [
      "test/**/*.{test,spec}.{ts,tsx}",
      "src/**/*.test.{ts,tsx}",
      "eslint.config.test.ts",
    ],
    coverage: {
      provider: "v8",
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
      reporter: ["text", "lcov", "cobertura"],
      include: ["src/**/*.ts", "src/**/*.tsx"],
      exclude: ["**/*.test.{ts,tsx}", "**/*.d.ts"],
    },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
