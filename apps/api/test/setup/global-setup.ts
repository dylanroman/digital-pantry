import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

import { loadTestEnv } from "./test-env";

/** Applies all migrations to the test database once before the suite runs. */
export default function globalSetup(): void {
  loadTestEnv();
  const apiRoot = resolve(__dirname, "../..");
  execFileSync(
    resolve(apiRoot, "node_modules/.bin/prisma"),
    ["migrate", "deploy"],
    {
      cwd: apiRoot,
      env: process.env,
      stdio: "pipe",
    },
  );
}
