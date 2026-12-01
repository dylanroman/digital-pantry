import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";

import { API_URL } from "../playwright.config";
import { closeWelcome, createUser, PASSWORD, signIn } from "./fixtures";

test("sign up, log out, and log back in", async ({ page }) => {
  const email = `e2e-${randomUUID()}@example.com`;

  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole("link", { name: "Create an account" }).click();

  await page.getByLabel("First name").fill("Grace");
  await page.getByLabel("Last name").fill("Hopper");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/pantries$/);
  // It stays until it's closed, then it's gone for good.
  await expect(
    page.getByRole("heading", { name: "Welcome, Grace!" }),
  ).toBeVisible();
  await page.reload();
  await closeWelcome(page, "Grace");
  await page.reload();
  await expect(page.getByText("Hi, Grace")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "No pantries yet" }),
  ).toBeVisible();

  // The session cookie is httpOnly: page scripts can't read the token.
  expect(await page.evaluate(() => document.cookie)).not.toContain(
    "dp_session",
  );

  await page.getByRole("button", { name: /log out/i }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel("Email").fill(email.toUpperCase());
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/pantries$/);
  await expect(page.getByText("Hi, Grace")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("shows server-side validation from the API", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("First name").fill("Weak");
  await page.getByLabel("Last name").fill("Password");
  await page.getByLabel("Email").fill(`e2e-${randomUUID()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("short");
  await page.getByLabel("Confirm password", { exact: true }).fill("short");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(
    page.getByText(/Password must be 12-128 characters/),
  ).toBeVisible();
  // The typed values are kept.
  await expect(page.getByLabel("First name")).toHaveValue("Weak");
});

test("rejects a wrong password", async ({ page }) => {
  const user = await createUser();
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("Wrong-Password-1");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Invalid email or password" }),
  ).toBeVisible();
});

test("redirects signed-out users to login and back afterwards", async ({
  page,
}) => {
  const user = await createUser();
  await page.goto("/foods?show=usda");
  await expect(page).toHaveURL(/\/login\?next=%2Ffoods%3Fshow%3Dusda$/);

  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/foods\?show=usda$/);
});

test("an invalid session cookie sends the user to log in again", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    { name: "dp_session", value: "not-a-real-token", url: baseURL! },
  ]);
  await page.goto("/pantries");
  await expect(page).toHaveURL(/\/login\?expired=1$/);
  await expect(page.getByText("Your session ended")).toBeVisible();
});

test("show and hide the password when signing up and logging in", async ({
  page,
}) => {
  await page.goto("/signup");
  const password = page.getByLabel("Password", { exact: true });
  const confirm = page.getByLabel("Confirm password", { exact: true });
  await password.fill("short");
  await confirm.fill("other");
  await expect(password).toHaveAttribute("type", "password");

  // Each field has its own button, which keeps what was typed.
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("short");
  await expect(confirm).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show confirm password" }).click();
  await expect(confirm).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");

  await page.goto("/login");
  await page.getByLabel("Email").fill("nobody@example.com");
  await password.fill("Wrong-Password-1");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  // Submitting hides it again.
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText(/invalid|incorrect/i)).toBeVisible();
  await expect(password).toHaveAttribute("type", "password");
});

test("logging out ends the session, not just the cookie", async ({ page }) => {
  const user = await createUser();
  await signIn(page, user);
  await page.goto("/pantries");
  await page.getByRole("button", { name: /log out/i }).click();
  await expect(page).toHaveURL(/\/login$/);

  // A copy of the cookie no longer works.
  await signIn(page, user);
  await page.goto("/pantries");
  await expect(page).toHaveURL(/\/login\?expired=1$/);
});

test("log out everywhere", async ({ page, browser }) => {
  const user = await createUser();
  await signIn(page, user);
  const otherDevice = await (await browser.newContext()).newPage();
  await otherDevice.goto("/login");
  await otherDevice.getByLabel("Email").fill(user.email);
  await otherDevice.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await otherDevice.getByRole("button", { name: "Log in" }).click();
  await expect(otherDevice).toHaveURL(/\/pantries$/);

  await page.goto("/account");
  const button = page.getByRole("button", { name: "Log out everywhere" });
  await button.click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await button.click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Log out everywhere" })
    .click();
  await expect(page).toHaveURL(/\/login$/);

  await otherDevice.reload();
  await expect(otherDevice).toHaveURL(/\/login\?expired=1$/);
  await otherDevice.context().close();
});

test("too many wrong passwords for one email", async ({ page }) => {
  const user = await createUser();
  for (let i = 0; i < 20; i++) {
    await fetch(`${API_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, password: "Wrong-1" }),
    });
  }
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(
    page.getByText(/Too many failed logins for this email. Try again in 15/),
  ).toBeVisible();
});
