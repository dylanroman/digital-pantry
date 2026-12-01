import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";

import { closeWelcome, createUser, expect, PASSWORD, test } from "./fixtures";

// Google is e2e/mock-google-server.mjs: an account chooser form, and real
// RS256 ID tokens that the API verifies against the mock's JWKS.

const gmail = () => `g-${randomUUID().slice(0, 8)}@gmail.com`;

/** Fills in the fake Google account chooser. */
async function chooseGoogleAccount(
  page: Page,
  email: string,
  { first = "Grace", last = "Hopper", verified = true, cancel = false } = {},
) {
  await expect(
    page.getByRole("heading", { name: "Choose an account" }),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel("First name").fill(first);
  await page.getByLabel("Last name").fill(last);
  if (!verified) await page.getByLabel("Email verified").uncheck();
  await page
    .getByRole("button", { name: cancel ? "Cancel" : "Continue" })
    .click();
}

async function logOut(page: Page) {
  await page.getByRole("button", { name: "Log out", exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
}

test("sign up with Google, then sign in with it again", async ({ page }) => {
  const email = gmail();
  await page.goto("/signup");
  await page.getByRole("link", { name: "Sign up with Google" }).click();
  await chooseGoogleAccount(page, email);
  await expect(page).toHaveURL(/\/pantries$/);
  await closeWelcome(page, "Grace");
  await expect(page.getByText("Grace Hopper")).toBeVisible();

  // A Google-only account doesn't need (or get asked for) a password.
  await page.goto("/account");
  await expect(page.getByText("Not needed")).toBeVisible();
  await expect(
    page.getByText("You sign in with Google, so you don't need a password."),
  ).toBeVisible();
  await expect(page.getByLabel("New password")).toBeHidden();
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();
  await expect(page.getByText(/so it stays connected/)).toBeVisible();

  await logOut(page);
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await chooseGoogleAccount(page, email);
  await expect(page).toHaveURL(/\/pantries$/);
  await expect(page.getByText("Grace Hopper")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("an existing account confirms its password before Google is linked", async ({
  page,
}) => {
  const existing = await createUser("Ada", "Lovelace");
  await page.goto("/login");
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await chooseGoogleAccount(page, existing.email.toUpperCase());

  await expect(page).toHaveURL(/\/link-google$/);
  await expect(
    page.getByRole("heading", { name: "Link your Google account" }),
  ).toBeVisible();
  await expect(page.getByText(existing.email)).toBeVisible();

  await page.getByLabel("Password", { exact: true }).fill("Not-The-Password-1");
  await page.getByRole("button", { name: "Link Google and log in" }).click();
  await expect(page.getByText("That password isn't right.")).toBeVisible();

  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Link Google and log in" }).click();
  await expect(page).toHaveURL(/\/pantries$/);
  await expect(page.getByText("Ada Lovelace")).toBeVisible();

  // Next time Google signs straight in.
  await logOut(page);
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await chooseGoogleAccount(page, existing.email);
  await expect(page).toHaveURL(/\/pantries$/);
});

test("connect and disconnect Google from the Account page", async ({
  page,
  user,
}) => {
  await page.goto("/account");
  await expect(page.getByText("Not connected")).toBeVisible();

  // A Google account with a different email is refused.
  await page.getByRole("link", { name: "Connect Google" }).click();
  await chooseGoogleAccount(page, gmail());
  await expect(page).toHaveURL(/\/account\?google=email-mismatch/);
  await expect(
    page.getByText(/Connect a Google account that uses the same email/),
  ).toBeVisible();

  await page.getByRole("link", { name: "Connect Google" }).click();
  await chooseGoogleAccount(page, user.email);
  await expect(page).toHaveURL(/\/account\?google=linked/);
  await expect(
    page.getByText("Google is connected.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Disconnect Google" }).click();
  await expect(page.getByText("Google disconnected")).toBeVisible();
  await expect(page.getByText("Not connected")).toBeVisible();
});

test("a Google-only account can add a password", async ({ page }) => {
  const email = gmail();
  await page.goto("/login");
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await chooseGoogleAccount(page, email, {
    first: "Katherine",
    last: "Johnson",
  });
  await expect(page).toHaveURL(/\/pantries$/);
  await closeWelcome(page, "Katherine");

  await page.goto("/account");
  await page.getByText("Add a password (optional)").click();
  await page.getByLabel("New password").fill(PASSWORD);
  await page.getByLabel("Confirm password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByText("Password set.", { exact: false })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Disconnect Google" }),
  ).toBeVisible();

  await logOut(page);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/pantries$/);
});

test("cancelled and unverified Google sign-ins explain what happened", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await chooseGoogleAccount(page, gmail(), { cancel: true });
  await expect(page).toHaveURL(/\/login\?google=cancelled/);
  await expect(page.getByText("Google sign-in was cancelled.")).toBeVisible();

  await page.getByRole("link", { name: "Continue with Google" }).click();
  await chooseGoogleAccount(page, gmail(), { verified: false });
  await expect(page).toHaveURL(/\/login\?google=unverified/);
  await expect(page.getByText(/email isn't verified/)).toBeVisible();
});
