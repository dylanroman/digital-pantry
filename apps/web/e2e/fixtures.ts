import { randomUUID } from "node:crypto";

import { test as base, expect, type Page } from "@playwright/test";

import { API_URL, WEB_URL } from "../playwright.config";

export const PASSWORD = "Correct-Horse-42";

export interface TestUser {
  email: string;
  firstName: string;
  lastName: string;
  token: string;
  userId: string;
}

/** Registers a user straight through the API (faster than the sign-up UI). */
export async function createUser(
  firstName = "Test",
  lastName = "User",
): Promise<TestUser> {
  const email = `e2e-${randomUUID()}@example.com`;
  const response = await fetch(`${API_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD, firstName, lastName }),
  });
  if (!response.ok)
    throw new Error(
      `register failed: ${response.status} ${await response.text()}`,
    );
  const { data } = (await response.json()) as {
    data: { accessToken: string; user: { userId: string } };
  };
  return {
    email,
    firstName,
    lastName,
    token: data.accessToken,
    userId: data.user.userId,
  };
}

/** Signs the page in by setting the session cookie the login action would set. */
export async function signIn(page: Page, user: TestUser) {
  await page.context().addCookies([
    {
      name: "dp_session",
      value: user.token,
      url: WEB_URL,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}

/** Closes what new accounts see first: how to get the phone app. */
export async function closeWelcome(page: Page, firstName: string) {
  const dialog = page.getByRole("dialog", { name: `Welcome, ${firstName}!` });
  await expect(dialog.getByText(/Add to Home Screen/)).toBeVisible();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog).toBeHidden();
}

export async function createPantryViaUi(page: Page, name: string) {
  await page.goto("/pantries");
  await page.getByRole("button", { name: "New pantry" }).click();
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "Name" })
    .fill(name);
  await page.getByRole("button", { name: "Create pantry" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

export const test = base.extend<{ user: TestUser }>({
  user: async ({ page }, use) => {
    const user = await createUser("Olivia", "Owner");
    await signIn(page, user);
    await use(user);
  },
});

export { expect };
