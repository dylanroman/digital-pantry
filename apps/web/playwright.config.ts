import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests: the real API and the built web app, against their own
 * database (created and migrated automatically, never the dev database).
 *
 * Run with `pnpm turbo run test:e2e --filter=web` (builds both apps first).
 * Needs the Docker Postgres from apps/api (`pnpm --filter api db:up`).
 */
const API_PORT = 4100;
const WEB_PORT = 3100;
export const API_URL = `http://localhost:${API_PORT}`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;
const DATABASE_URL =
  process.env.WEB_E2E_DATABASE_URL ??
  "postgresql://pantry:pantry@localhost:5433/digital_pantry_web_e2e_test?schema=public";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  timeout: 30_000,
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // Migrate + seed the e2e database, then serve the built API.
      command:
        "pnpm --filter api db:migrate:deploy && pnpm --filter api db:seed && pnpm --filter api start:prod",
      url: `${API_URL}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_ENV: "test",
        PORT: String(API_PORT),
        DATABASE_URL,
        JWT_SECRET: "web-e2e-secret-that-is-at-least-32-characters",
        LOG_LEVEL: "silent",
        SWAGGER_ENABLED: "false",
        AUTH_RATE_LIMIT_MAX: "1000",
        // No FDC key: tests only use USDA foods already in the database.
        FDC_API_KEY: "",
      },
    },
    {
      command: `pnpm exec next start --port ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/login`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { API_URL },
    },
  ],
});
