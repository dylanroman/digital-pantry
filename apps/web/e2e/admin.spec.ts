import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { Page } from "@playwright/test";

import { DATABASE_URL } from "../playwright.config";
import { createUser, expect, signIn, test } from "./fixtures";

const ADMIN_PASSWORD = "Admin-Horse-4242";

/** Runs the real command, answering its questions. */
function createAdmin() {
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

async function logIn(page: Page, email: string, password = ADMIN_PASSWORD) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

test("the admin page has its own login", async ({ page }) => {
  const email = createAdmin();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );

  await logIn(page, email, "Wrong-Password-1");
  await expect(page.getByText("Invalid email or password.")).toBeVisible();
  await logIn(page, email);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByText(email)).toBeVisible();

  // It isn't a user login, and its cookie stays on /admin.
  const [cookie] = await page.context().cookies(page.url());
  expect(cookie).toMatchObject({
    name: "dp_admin",
    path: "/admin",
    httpOnly: true,
    sameSite: "Strict",
  });
  expect(await page.context().cookies(new URL("/", page.url()).href)).toEqual(
    [],
  );

  await page.getByRole("button", { name: "Log out", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  // A copy of the cookie no longer works.
  await page.context().addCookies([cookie!]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login\?expired=1$/);
});

test("users can't open the admin page, and nothing links to it", async ({
  page,
  user,
}) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await logIn(page, user.email, "Correct-Horse-42");
  await expect(page.getByText("Invalid email or password.")).toBeVisible();

  // Nor with their own token in the admin cookie.
  await page.context().addCookies([
    {
      name: "dp_admin",
      value: user.token,
      domain: "localhost",
      path: "/admin",
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login\?expired=1$/);

  for (const path of ["/pantries", "/grocery-list", "/foods", "/account"]) {
    await page.goto(path);
    expect(await page.content()).not.toContain("/admin");
  }
  await page.context().clearCookies();
  for (const path of ["/login", "/signup"]) {
    await page.goto(path);
    expect(await page.content()).not.toContain("/admin");
  }
});

test("admins can find, log out and delete users", async ({ page, browser }) => {
  const person = await createUser("Findable", "Person");
  const theirPage = await (await browser.newContext()).newPage();
  await signIn(theirPage, person);
  await theirPage.goto("/pantries");
  await expect(theirPage.getByText("Hi, Findable")).toBeVisible();

  const email = createAdmin();
  await page.goto("/admin");
  await logIn(page, email);
  await page
    .getByRole("searchbox", { name: "Search users" })
    .fill(person.email);
  await page.getByRole("button", { name: "Search" }).click();
  const users = page.getByRole("list", { name: "Users" });
  await expect(users.getByRole("listitem")).toHaveCount(1);
  await expect(users.getByText("Findable Person")).toBeVisible();
  await expect(users.getByText("1 login")).toBeVisible();

  await page.getByRole("button", { name: `Log out ${person.email}` }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Log out" })
    .click();
  await expect(users.getByText("1 login")).toBeHidden();
  await theirPage.reload();
  await expect(theirPage).toHaveURL(/\/login\?expired=1$/);
  await theirPage.context().close();

  await page.getByRole("button", { name: `Delete ${person.email}` }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this account?" });
  const confirm = dialog.getByRole("button", { name: "Delete account" });
  await expect(confirm).toBeDisabled();
  await dialog
    .getByLabel("Type their email to confirm")
    .fill("someone@example.com");
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Type their email to confirm").fill(person.email);
  await confirm.click();
  await expect(page.getByText(/No users match/)).toBeVisible();
});

test("the retention charts", async ({ page, user }) => {
  // Someone who used the app today.
  await page.goto("/pantries");
  await expect(page.getByText(`Hi, ${user.firstName}`)).toBeVisible();

  const email = createAdmin();
  await page.goto("/admin/retention");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await logIn(page, email);
  await page.getByRole("link", { name: "Retention" }).click();
  await expect(
    page.getByRole("heading", { name: "Weekly retention" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Daily retention" }),
  ).toBeVisible();

  // Pointing at a bar and focusing it both show its numbers.
  const weeks = page.getByRole("list", { name: "Active users per week" });
  const thisWeek = weeks.getByRole("listitem").last();
  await expect(thisWeek).toHaveAttribute(
    "aria-label",
    /^Week of .* \(so far\): [1-9]\d* new, \d+ returning$/,
  );
  await thisWeek.hover();
  await expect(page.getByText(/^Week of .* \(so far\)$/).first()).toBeVisible();

  // Daily is on the same page.
  const today = page
    .getByRole("list", { name: "Active users per day" })
    .getByRole("listitem")
    .last();
  await expect(today).toHaveAttribute(
    "aria-label",
    /\(so far\): [1-9]\d* new, \d+ returning$/,
  );
  await page.getByText("Show as a table").last().click();
  await expect(
    page.getByRole("columnheader", { name: "Total" }).last(),
  ).toBeVisible();
});
