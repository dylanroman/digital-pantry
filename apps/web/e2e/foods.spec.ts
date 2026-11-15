import { randomUUID } from "node:crypto";

import { expect, test } from "./fixtures";

test("create, edit, and delete a custom food with nutrition", async ({
  page,
  user: _user,
}) => {
  const name = `Granola ${randomUUID().slice(0, 6)}`;
  await page.goto("/foods");
  await page.getByRole("button", { name: "New food" }).click();

  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Name" }).fill(name);
  await dialog.getByLabel("Serving size amount").fill("55");
  await dialog.getByLabel("Serving size unit").selectOption({ label: "g" });
  await dialog.getByRole("button", { name: "Add nutrient" }).click();
  await dialog
    .getByLabel("Nutrient 1", { exact: true })
    .selectOption({ label: "Protein (g)" });
  await dialog.getByLabel("Amount in g").fill("6.25");
  await dialog.getByRole("button", { name: "Create food" }).click();
  // Wait for the Server Action to finish before navigating away.
  await expect(page.getByText(`Created ${name}`)).toBeVisible();
  await expect(dialog).toBeHidden();

  await page.goto(`/foods?show=mine&q=${encodeURIComponent(name)}`);
  const card = page.getByRole("listitem").filter({ hasText: name });
  await expect(card).toBeVisible();
  await expect(card.getByText("Yours")).toBeVisible();
  await expect(card.getByText("Serving: 55 g")).toBeVisible();

  // Details show the nutrient per serving.
  await card.getByRole("button", { name, exact: true }).click();
  await expect(
    page.getByRole("dialog").getByRole("row", { name: /Protein 6\.25 g/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  // Edit.
  await card.getByRole("button", { name: `Edit ${name}` }).click();
  await expect(
    page.getByRole("dialog").getByRole("textbox", { name: "Name" }),
  ).toHaveValue(name);
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "Name" })
    .fill(`${name} (maple)`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByRole("button", { name: `${name} (maple)`, exact: true }),
  ).toBeVisible();

  // Delete.
  await page.getByRole("button", { name: `Delete ${name} (maple)` }).click();
  await page.getByRole("button", { name: "Delete food" }).click();
  await expect(
    page.getByRole("button", { name: `${name} (maple)`, exact: true }),
  ).toHaveCount(0);
});

test("filter the catalog to USDA foods", async ({ page, user: _user }) => {
  await page.goto("/foods");
  await page.getByRole("combobox", { name: "Show" }).selectOption("usda");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/show=usda/);
  await expect(page.getByRole("button", { name: "Rolled Oats" })).toBeVisible();
  await expect(page.getByText("Custom", { exact: true })).toHaveCount(0);
});

test("filter the catalog by USDA category", async ({ page, user: _user }) => {
  await page.goto("/foods");
  await page
    .getByRole("combobox", { name: "Category" })
    .selectOption({ label: "Milk" });
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/category=/);
  await expect(
    page.getByRole("button", { name: "Whole Milk", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Rolled Oats" })).toHaveCount(
    0,
  );
});

test("update your profile", async ({ page, user: _user }) => {
  await page.goto("/account");
  await page.getByLabel("First name").fill("Olive");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile updated")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("First name")).toHaveValue("Olive");
});
