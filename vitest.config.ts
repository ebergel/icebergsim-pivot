import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    passWithNoTests: true,
    coverage: {
      provider: "v8",
      include: ["packages/pivot-core/src/**", "packages/pivot-react/src/**"],
      reporter: ["text", "json-summary"],
      // phases are gated red-before-green; coverage must be measurable
      // while later-phase cases still fail
      reportOnFailure: true,
    },
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/**/*.spec.ts"],
          exclude: ["tests/components/**", "tests/slow/**"],
          setupFiles: ["tests/setup/fastcheck.ts"],
          // engine-backed properties run 100 fast-check iterations in CI
          // (25 locally) — the 5s default is too tight on CI runners
          testTimeout: 60_000,
        },
      },
      {
        test: {
          name: "unit-dom",
          environment: "jsdom",
          include: ["tests/components/**/*.spec.{ts,tsx}"],
          setupFiles: ["tests/setup/fastcheck.ts", "tests/setup/rtl.ts"],
        },
      },
      {
        test: {
          name: "slow",
          environment: "node",
          include: ["tests/slow/**/*.spec.ts"],
          setupFiles: ["tests/setup/fastcheck.ts"],
          testTimeout: 120_000,
        },
      },
    ],
  },
});
