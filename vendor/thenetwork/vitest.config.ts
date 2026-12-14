import { defineConfig } from "vitest/config";

const conditions = ["node", "module", "development|production"];
const parity = process.env.NETWORK_PARITY_ONLY === "1";
if (!parity && (!process.env.OBSERVATORY_PG_DIR?.match(/[/\\]autogtm-network-[a-zA-Z0-9]+[/\\]pg$/)
  || process.env.LIVE_TEST_EXISTING_POSTGRES_ONLY !== "1"
  || process.env.REQUIRE_PG !== "1")) throw new Error("Use pnpm network test to provision a private PostgreSQL cluster.");

export default defineConfig({
  resolve: { conditions, dedupe: ["effect", "vibelang-runtime"] },
  ssr: { resolve: { conditions, externalConditions: ["node", "module-sync"] } },
  test: {
    include: parity ? [
      "packages/mock-services/test/*.test.ts",
      "tests/e2e/network-isolation.test.ts",
    ] : [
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
