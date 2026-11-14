import { createPantryViaUi, expect, test } from "./fixtures";

test("manage foods in a pantry", async ({ page, user: _user }) => {
  await createPantryViaUi(page, "Home Kitchen");
  await expect(
    page.getByRole("heading", { name: "This pantry is empty" }),
  ).toBeVisible();

  // Add from the catalog search.
  await page.getByRole("button", { name: "Add food" }).first().click();
  await page.getByRole("searchbox", { name: "Search foods" }).fill("oats");
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "Quantity" })
    .fill("2");
  await page.getByRole("button", { name: "Add Rolled Oats" }).click();
  const oats = page.getByRole("article", { name: "Rolled Oats" });
  await expect(oats).toBeVisible();
  await expect(
    oats.getByRole("button", { name: /^Quantity 2\./ }),
  ).toBeVisible();

  // +1, then −1 (consume).
  await oats.getByRole("button", { name: "Add 1 Rolled Oats" }).click();
  await expect(
    oats.getByRole("button", { name: /^Quantity 3\./ }),
  ).toBeVisible();
  await oats.getByRole("button", { name: "Use 1 Rolled Oats" }).click();
  await expect(
    oats.getByRole("button", { name: /^Quantity 2\./ }),
  ).toBeVisible();

  // Exact quantity.
  await oats.getByRole("button", { name: /^Quantity 2\./ }).click();
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "Quantity" })
    .fill("0.5");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    oats.getByRole("button", { name: /^Quantity 0\.5\./ }),
  ).toBeVisible();
  await expect(oats.getByText("Low stock")).toBeVisible();

  // Using the last of it asks first, then removes it.
  await oats
    .getByRole("button", { name: "Use the last of Rolled Oats" })
    .click();
  await expect(page.getByRole("alertdialog")).toContainText(
    "Use the last of Rolled Oats?",
  );
  await page.getByRole("button", { name: "Use it up" }).click();
  await expect(oats).toHaveCount(0);

  // Add by USDA FoodData Central ID (a seeded food, so no USDA call is made).
  await page.getByRole("button", { name: "Add food" }).first().click();
  await page.getByRole("tab", { name: "USDA ID" }).click();
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "FoodData Central ID" })
    .fill("9000002");
  await page.getByRole("button", { name: "Add from USDA" }).click();
  const milk = page.getByRole("article", { name: "Whole Milk" });
  await expect(milk).toBeVisible();

  // Nutrition details.
  await milk
    .getByRole("button", { name: "Nutrition and details for Whole Milk" })
    .click();
  const details = page.getByRole("dialog");
  await expect(
    details.getByRole("rowheader", { name: "Total lipid (fat)" }),
  ).toBeVisible();
  await expect(details.getByText("240 ml")).toBeVisible();
  await page.keyboard.press("Escape");

  // Create a custom food straight into the pantry.
  await page.getByRole("button", { name: "Add food" }).first().click();
  await page.getByRole("tab", { name: "Custom" }).click();
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "Name" })
    .fill("Leftover Chili");
  await page.getByRole("button", { name: "Create and add" }).click();
  const chili = page.getByRole("article", { name: "Leftover Chili" });
  await expect(chili).toBeVisible();
  await expect(chili.getByText("Custom")).toBeVisible();

  // Filters.
  await page.getByRole("combobox", { name: "Show" }).selectOption("custom");
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.getByRole("combobox", { name: "Show" }).selectOption("all");
  await page
    .getByRole("searchbox", { name: "Search this pantry" })
    .fill("milk");
  await expect(page.getByRole("article")).toHaveCount(1);
});

test("adding a duplicate food explains what to do", async ({
  page,
  user: _user,
}) => {
  await createPantryViaUi(page, "Dupes");
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "Add food" }).first().click();
    await page.getByRole("tab", { name: "USDA ID" }).click();
    await page
      .getByRole("dialog")
      .getByRole("textbox", { name: "FoodData Central ID" })
      .fill("9000001");
    await page.getByRole("button", { name: "Add from USDA" }).click();
  }
  await expect(
    page.getByRole("alert").filter({ hasText: "already in the pantry" }),
  ).toBeVisible();
});

test("rename and delete a pantry", async ({ page, user: _user }) => {
  await createPantryViaUi(page, "Temporary");
  await page.getByRole("button", { name: "Rename" }).click();
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "Name" })
    .fill("Garage Freezer");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Garage Freezer" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete pantry" }).click();
  await expect(page).toHaveURL(/\/pantries$/);
  await expect(page.getByRole("link", { name: /Garage Freezer/ })).toHaveCount(
    0,
  );
});

test("pantries you can't access show the not-found page", async ({
  page,
  user: _user,
}) => {
  await page.goto("/pantries/00000000-0000-4000-8000-000000000000");
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
});
