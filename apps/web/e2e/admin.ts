import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import { expect, type Page } from "@playwright/test";

import { DATABASE_URL } from "../playwright.config";

export const ADMIN_PASSWORD = "Admin-Horse-4242";

/** Runs the real command, answering its questions. */
export function createAdmin() {
  const email = `admin-${randomUUID()}@example.com`;
  const result = spawnSync("pnpm", ["admin:create"], {
    cwd: fileURLToPath(new URL("../../api", import.meta.url)),
    env: { ...process.env, DATABASE_URL },
    input: `${email}\n${ADMIN_PASSWORD}\n${ADMIN_PASSWORD}\n`,
    encoding: "utf8",
  });
  expect(result.stdout).toContain(`Created the admin ${email}`);
  return email;
}

export async function logInAsAdmin(
  page: Page,
  email: string,
  password = ADMIN_PASSWORD,
) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}
