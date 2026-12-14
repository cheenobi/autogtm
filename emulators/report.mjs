import { reportPage } from "../packages/engine/src/lab-report.ts";

if (process.argv.length !== 2) throw new Error("Usage: pnpm --silent qa:report > coverage.html");
process.stdout.write(reportPage());
