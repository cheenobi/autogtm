import { defineConfig } from "vitest/config";

const conditions = ["node", "module", "development|production"];

export default defineConfig({
  resolve: { conditions, dedupe: ["effect", "vibelang-runtime"] },
  ssr: { resolve: { conditions, externalConditions: ["node", "module-sync"] } },
  test: {
    include: process.env.NETWORK_PARITY_ONLY === "1" ? ["packages/mock-services/test/*.test.ts"] : [
      "apps/marketing/test/**/*.test.ts",
      "tests/e2e/marketing-twins.e2e.test.ts",
      "tests/qa/marketing-stories.qa.test.ts",
    ],
    environment: "node",
    pool: "forks",
    execArgv: ["--import", "tsx"],
    maxWorkers: 2,
    expect: { poll: { timeout: 15_000 } },
    testTimeout: 180_000,
    hookTimeout: 180_000,
    allowOnly: false,
    passWithNoTests: false,
    retry: 0,
  },
});
