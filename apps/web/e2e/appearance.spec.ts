import type { Page } from "@playwright/test";

import { createPantryViaUi, expect, test } from "./fixtures";

const LIGHT = "rgb(250, 247, 242)";
const DARK = "rgb(24, 21, 18)";

async function addOats(page: Page) {
  await page.getByRole("button", { name: "Add food" }).first().click();
  await page.getByRole("tab", { name: "My catalog" }).click();
  await page
    .getByRole("searchbox", { name: "Search your catalog" })
    .fill("oats");
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "Quantity" })
    .fill("2");
  await page.getByRole("button", { name: "Add Rolled Oats" }).click();
}

test("a pantry can be shown as a list, and stays that way", async ({
  page,
  user: _user,
}) => {
  await createPantryViaUi(page, "Home Kitchen");
  await addOats(page);
  const oats = page.getByRole("article", { name: "Rolled Oats" });
  await expect(oats).toBeVisible();
  const view = page.getByRole("group", { name: "View" });
  const grid = view.getByRole("button", { name: "Grid view" });
  const list = view.getByRole("button", { name: "List view" });
  await expect(grid).toHaveAttribute("aria-pressed", "true");
  const card = (await oats.boundingBox())!;

  await list.click();
  await expect(list).toHaveAttribute("aria-pressed", "true");
  await expect(grid).toHaveAttribute("aria-pressed", "false");
  const row = (await oats.boundingBox())!;
  expect(row.height).toBeLessThan(card.height / 2);
  expect(row.width).toBeGreaterThan(card.width * 2);

  // The same things can be done from a row.
  await oats.getByRole("button", { name: "Add 1 Rolled Oats" }).click();
  await expect(
    oats.getByRole("button", { name: /^Quantity 3\./ }),
  ).toBeVisible();
  await oats.getByRole("button", { name: "Use 1 Rolled Oats" }).click();
  await expect(
    oats.getByRole("button", { name: /^Quantity 2\./ }),
  ).toBeVisible();
  await oats.getByRole("button", { name: "Edit Rolled Oats" }).click();
  const edit = page.getByRole("dialog", { name: "Edit Rolled Oats" });
  await edit.getByRole("textbox", { name: "Quantity" }).fill("1");
  await edit.getByRole("textbox", { name: "Notes" }).fill("Top shelf");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(oats.getByText("Low stock")).toBeVisible();
  await expect(oats.getByText("Top shelf")).toBeVisible();

  // Pressing the row away from its buttons opens the details.
  await oats.click({ position: { x: row.width / 2, y: 8 } });
  await expect(page.getByRole("dialog", { name: "Rolled Oats" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Remembered after a reload, and in other pantries.
  await page.reload();
  await expect(list).toHaveAttribute("aria-pressed", "true");
  expect((await oats.boundingBox())!.height).toBeLessThan(card.height / 2);
  await createPantryViaUi(page, "Cabin");
  await addOats(page);
  await expect(list).toHaveAttribute("aria-pressed", "true");

  await oats
    .getByRole("button", { name: "Remove Rolled Oats from this pantry" })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(oats).toHaveCount(0);
});

test("rows fit on a phone", async ({ page, user: _user }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await createPantryViaUi(page, "Home Kitchen");
  await addOats(page);
  await page.getByRole("button", { name: "List view" }).click();
  const oats = page.getByRole("article", { name: "Rolled Oats" });
  await oats.getByRole("button", { name: /^Quantity 2\./ }).click();
  await expect(
    page.getByRole("dialog", { name: "Edit Rolled Oats" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  for (const button of await oats.getByRole("button").all()) {
    if (!(await button.isVisible())) continue;
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
});

test("dark mode can be chosen, and is there from the first paint", async ({
  page,
  user: _user,
}) => {
  const body = page.locator("body");
  const bar = page.locator('meta[name="theme-color"]');
  await page.goto("/account");
  await expect(body).toHaveCSS("background-color", LIGHT);
  const theme = page.getByRole("group", { name: "Theme" });
  await expect(theme.getByRole("radio", { name: "Device" })).toBeChecked();

  await theme.getByText("Dark").click();
  await expect(body).toHaveCSS("background-color", DARK);
  await expect(bar).toHaveCount(1);
  await expect(bar).toHaveAttribute("content", "#181512");

  // The server sends it dark.
  const html = await (await page.request.get("/pantries")).text();
  expect(html).toMatch(/<html[^>]* data-theme="dark"/);
  await page.reload();
  await expect(body).toHaveCSS("background-color", DARK);
  await expect(theme.getByRole("radio", { name: "Dark" })).toBeChecked();

  // Still there on other pages, and after logging out.
  await page.getByRole("link", { name: "Pantries", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Pantries|pantries/,
  );
  await expect(body).toHaveCSS("background-color", DARK);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(body).toHaveCSS("background-color", DARK);
});

test("light mode wins over a dark device, and device follows it", async ({
  page,
  user: _user,
}) => {
  const body = page.locator("body");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/account");
  await expect(body).toHaveCSS("background-color", DARK);

  const theme = page.getByRole("group", { name: "Theme" });
  await theme.getByText("Light").click();
  await expect(body).toHaveCSS("background-color", LIGHT);
  await theme.getByText("Device").click();
  await expect(body).toHaveCSS("background-color", DARK);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(body).toHaveCSS("background-color", LIGHT);
});
