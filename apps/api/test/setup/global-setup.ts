import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

import { config } from "dotenv";

// Node loads this file itself (not through Jest's module mapper), so it
// imports only packages: "./x.js" wouldn't resolve to x.ts here.

/**
 * Loads .env.test (overriding the shell, so a dev DATABASE_URL can never leak
 * in) and refuses to continue unless the target database is a *_test database,
 * because the e2e suite truncates every table.
 */
export function loadTestEnv(): void {
  process.env.NODE_ENV = "test";
  config({
    path: resolve(import.meta.dirname, "../../.env.test"),
    override: true,
    quiet: true,
  });

  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Create apps/api/.env.test (see README).",
    );
  }
  const databaseName = new URL(url).pathname.replace(/^\//, "");
  if (!databaseName.endsWith("_test")) {
    throw new Error(
      `Refusing to run e2e tests against "${databaseName}": the database name must end with "_test".`,
    );
  }
}

/** Applies all migrations to the test database once before the suite runs. */
export default function globalSetup(): void {
  loadTestEnv();
  const apiRoot = resolve(import.meta.dirname, "../..");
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
