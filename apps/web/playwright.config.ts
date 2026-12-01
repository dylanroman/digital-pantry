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
const MOCK_FDC_PORT = 4199;
const MOCK_GOOGLE_PORT = 4198;
const GOOGLE_CLIENT_ID = "e2e-google-client";
const GOOGLE_CLIENT_SECRET = "e2e-google-secret";
/** Lets the web app tell the API its visitors' IPs. */
export const WEB_API_SECRET = "web-e2e-api-secret-that-is-at-least-32-chars";

export const API_URL = `http://localhost:${API_PORT}`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;
export const DATABASE_URL =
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
      // Fake Google sign-in: signs real RS256 ID tokens with a test key.
      command: `node e2e/mock-google-server.mjs ${MOCK_GOOGLE_PORT} ${GOOGLE_CLIENT_ID} ${GOOGLE_CLIENT_SECRET}`,
      url: `http://localhost:${MOCK_GOOGLE_PORT}/health`,
      reuseExistingServer: false,
    },
    {
      // Fake USDA FoodData Central: the API's USDA search/import talks to it.
      command: `node e2e/mock-fdc-server.mjs ${MOCK_FDC_PORT} e2e-fdc-key`,
      url: `http://localhost:${MOCK_FDC_PORT}/health`,
      reuseExistingServer: false,
    },
    {
      // Migrate + seed the e2e database, load the sample USDA copy (branded,
      // Foundation and SR Legacy samples in apps/api/test/fixtures), then
      // serve the built API.
      command:
        "pnpm --filter api db:migrate:deploy && pnpm --filter api db:seed && pnpm --filter api db:load-usda test/fixtures/fdc-bulk-sample test/fixtures/fdc-foundation-sample test/fixtures/fdc-sr-legacy-sample && pnpm --filter api recipes:load test/fixtures/cookbook/pages.xml && pnpm --filter api start:prod",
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
        FDC_API_KEY: "e2e-fdc-key",
        FDC_API_BASE_URL: `http://localhost:${MOCK_FDC_PORT}/fdc/v1`,
        WEB_API_SECRET,
        GOOGLE_CLIENT_ID,
        GOOGLE_JWKS_URL: `http://localhost:${MOCK_GOOGLE_PORT}/jwks`,
      },
    },
    {
      command: `pnpm exec next start --port ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/login`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        API_URL,
        WEB_API_SECRET,
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
        GOOGLE_AUTH_URL: `http://localhost:${MOCK_GOOGLE_PORT}/authorize`,
        GOOGLE_TOKEN_URL: `http://localhost:${MOCK_GOOGLE_PORT}/token`,
      },
    },
  ],
});
