import type { Page } from "@playwright/test";

import { API_URL, WEB_API_SECRET } from "../playwright.config";
import { createAdmin, logInAsAdmin } from "./admin";
import {
  createPantryViaUi,
  createUser,
  expect,
  test,
  type TestUser,
} from "./fixtures";

// Recipes are from apps/api/test/fixtures/cookbook.
async function recipeId(user: TestUser, title: string) {
  const response = await fetch(
    `${API_URL}/recipes?search=${encodeURIComponent(title)}`,
    { headers: { Authorization: `Bearer ${user.token}` } },
  );
  const { data } = (await response.json()) as { data: { recipeId: string }[] };
  return data[0]?.recipeId;
}

async function addFromCatalog(page: Page, search: string, name: string) {
  await page.getByRole("button", { name: "Add food" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "My catalog" }).click();
  await dialog
    .getByRole("searchbox", { name: "Search your catalog" })
    .fill(search);
  await dialog
    .getByRole("button", { name: `Add ${name}`, exact: true })
    .click();
  await expect(dialog).toBeHidden();
}

test("find a recipe for the pantry and buy what's missing", async ({
  page,
  user: _user,
}) => {
  await createPantryViaUi(page, "Recipe Kitchen");
  const pantryUrl = page.url();
  await addFromCatalog(page, "eggs", "Large Eggs");
  await addFromCatalog(page, "milk", "Whole Milk");

  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Recipes" })
    .click();
  await expect(page.getByText("from Recipe Kitchen")).toBeVisible();
  const list = page.getByRole("list", { name: "Recipes", exact: true });
  // Pancakes need flour, eggs and milk: the closest.
  const first = list.getByRole("listitem").first();
  await expect(first).toContainText("Test Pancakes");
  await expect(first).toContainText("You have 2 of 3");
  await first.getByRole("link").click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Test Pancakes" }),
  ).toBeVisible();
  const ingredients = page.getByRole("list", { name: "Ingredients" });
  await expect(ingredients.getByText("You have: ")).toHaveCount(2);
  await expect(ingredients.getByText("Missing: ")).toHaveCount(1);
  await expect(ingredients.getByText("Kitchen staple: ")).toHaveCount(1);
  await expect(ingredients.getByText("Optional: ")).toHaveCount(1);
  // Safety, and credit.
  await expect(page.getByText(/Eggs and egg dishes: 160/)).toBeVisible();
  await expect(page.getByText("The pan is hot.")).toBeVisible();
  await expect(page.getByText(/hasn't tested/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Test Pancakes" }),
  ).toHaveAttribute(
    "href",
    "https://en.wikibooks.org/wiki/Cookbook:Test_Pancakes",
  );
  await expect(
    page.getByRole("link", { name: "CC BY-SA 4.0" }),
  ).toHaveAttribute("href", "https://creativecommons.org/licenses/by-sa/4.0/");

  await page
    .getByRole("button", { name: "Add missing to grocery list" })
    .click();
  await expect(
    page.getByText("Added 1 item to Recipe Kitchen's grocery list"),
  ).toBeVisible();

  // On the list, with check-off, and off again when it's bought.
  await page.goto("/grocery-list");
  const groceries = page.getByRole("list", {
    name: "Groceries for Recipe Kitchen",
  });
  await groceries.getByRole("checkbox", { name: /Flour/ }).check();
  await expect(async () => {
    await page.reload();
    await expect(
      groceries.getByRole("checkbox", { name: /Flour/ }),
    ).toBeChecked({ timeout: 1000 });
  }).toPass();
  await page.goto(pantryUrl);
  await page.getByRole("button", { name: "Add food" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Custom" }).click();
  await dialog.getByLabel(/name/i).first().fill("All-Purpose Flour");
  await dialog
    .getByRole("button", { name: /^(Create|Add)/ })
    .last()
    .click();
  await expect(dialog).toBeHidden();
  await page.goto("/grocery-list");
  await expect(
    page.getByRole("heading", { name: "Nothing to buy" }),
  ).toBeVisible();

  await page.goto("/recipes?q=pancakes");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list).toContainText("You have everything");
  await page.getByRole("searchbox", { name: "Search recipes" }).fill("zzz");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(
    page.getByRole("heading", { name: "No recipes found" }),
  ).toBeVisible();
});

test("hide recipes that need shopping", async ({ page, user: _user }) => {
  await createPantryViaUi(page, "Full Kitchen");
  const pantryUrl = page.url();
  await addFromCatalog(page, "eggs", "Large Eggs");
  await addFromCatalog(page, "milk", "Whole Milk");
  await page.goto("/recipes");
  const list = page.getByRole("list", { name: "Recipes", exact: true });
  const hide = page.getByRole("checkbox", {
    name: "Hide recipes I'd need to buy ingredients for",
  });
  await expect(list).toBeVisible();
  await hide.check();
  await expect(
    page.getByRole("heading", { name: "Nothing without shopping" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/have=all/);
  await page
    .getByRole("link", { name: "Show recipes that need shopping" })
    .click();
  await expect(list.getByRole("heading", { name: "Test Pasta" })).toBeVisible();
  await expect(hide).not.toBeChecked();

  await page.goto(pantryUrl);
  await page.getByRole("button", { name: "Add food" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Custom" }).click();
  await dialog.getByLabel(/name/i).first().fill("All-Purpose Flour");
  await dialog
    .getByRole("button", { name: /^(Create|Add)/ })
    .last()
    .click();
  await expect(dialog).toBeHidden();
  await page.goto("/recipes");
  await hide.check();
  await expect(
    page.getByRole("heading", { name: "Recipes you have everything for" }),
  ).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list).toContainText("Test Pancakes");

  // It stays on through a recipe and back, and a search.
  await list.getByRole("link").click();
  await page.getByRole("link", { name: "All recipes" }).click();
  await expect(hide).toBeChecked();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search recipes" }).fill("pasta");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText(/any recipe matching “pasta”/)).toBeVisible();
  await hide.uncheck();
  await expect(list).toContainText("Test Pasta");
  // There's nothing to have without a pantry.
  await page.goto("/recipes?pantry=none&have=all");
  await expect(list.getByRole("heading", { name: "Test Pasta" })).toBeVisible();
  await expect(hide).toHaveCount(0);
});

test("recommends recipes for what's in the pantry", async ({
  page,
  user: _user,
}) => {
  await createPantryViaUi(page, "Idea Kitchen");
  const picks = page.getByRole("list", { name: "Recommended recipes" });
  await expect(
    page.getByRole("heading", { name: "This pantry is empty" }),
  ).toBeVisible();
  await expect(picks).toHaveCount(0);

  // On the pantry, as soon as there's something to cook with.
  await addFromCatalog(page, "eggs", "Large Eggs");
  await addFromCatalog(page, "milk", "Whole Milk");
  const first = picks.getByRole("listitem").first();
  await expect(first).toContainText("Test Pancakes");
  await expect(first).toContainText("You have 2 of 3");
  await expect(first).toContainText(/Uses your (Egg, Milk|Milk, Egg)/);
  await expect(first).toContainText("To buy: Flour");

  await page.getByRole("link", { name: "More recipes" }).click();
  await expect(
    page.getByRole("heading", { name: "All recipes" }),
  ).toBeVisible();
  await expect(first).toContainText("Test Pancakes");
  // Not while searching, or without a pantry.
  await page.getByRole("searchbox", { name: "Search recipes" }).fill("pasta");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(
    page.getByRole("heading", { name: "Search results" }),
  ).toBeVisible();
  await expect(picks).toHaveCount(0);
  await page.goto("/recipes?pantry=none");
  await expect(
    page.getByRole("heading", { name: "All recipes" }),
  ).toBeVisible();
  await expect(picks).toHaveCount(0);

  // Not what they didn't like.
  await page.goto("/recipes");
  await first.getByRole("link").click();
  await page.getByRole("radio", { name: /^1 star:/ }).check({ force: true });
  await expect(async () => {
    await page.goto("/recipes");
    await expect(
      page.getByRole("heading", { name: "All recipes" }),
    ).toBeVisible();
    await expect(page.getByText("To buy: Flour")).toHaveCount(0, {
      timeout: 1000,
    });
    await expect(picks.getByText("Test Pancakes")).toHaveCount(0, {
      timeout: 1000,
    });
  }).toPass();
  // Others' ratings are averaged: don't leave this one for other tests.
  await page
    .getByRole("list", { name: "Recipes", exact: true })
    .getByRole("link", { name: /Test Pancakes/ })
    .click();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.getByRole("button", { name: "Clear" })).toHaveCount(0);
});

test("rate a recipe, change it and take it back", async ({ page, user }) => {
  const id = await recipeId(user, "Test Pasta");
  await page.goto(`/recipes/${id}`);
  const star = (n: number) =>
    page.getByRole("radio", { name: new RegExp(`^${n} stars?:`) });
  const saved = async (n: number | null) =>
    expect(async () => {
      await page.reload();
      if (n === null) {
        await expect(page.getByRole("button", { name: "Clear" })).toHaveCount(
          0,
          { timeout: 1000 },
        );
      } else await expect(star(n)).toBeChecked({ timeout: 1000 });
    }).toPass();

  await star(4).check({ force: true });
  await saved(4);
  // Shown with the first rating: no minimum.
  await expect(
    page.getByRole("img", { name: /out of 5, from \d+ rating/ }),
  ).toBeVisible();
  await star(5).check({ force: true });
  await saved(5);
  await page.getByRole("button", { name: "Clear" }).click();
  await saved(null);
});

test("reported recipes are hidden until an admin approves them", async ({
  page,
  user,
  browser,
}) => {
  // Reports are limited per visitor, so each run is a new one.
  const part = () => Math.floor(Math.random() * 254) + 1;
  const ip = `198.18.${part()}.${part()}`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  // Start clean, whatever earlier runs did.
  const admin = await (await browser.newContext()).newPage();
  const email = createAdmin();
  const review = async (action: "Approve" | "Remove", status: string) => {
    await admin.goto(`/admin/recipes?status=${status}&q=Test+Onion`);
    const button = admin.getByRole("button", {
      name: `${action} Test Onion Tart`,
    });
    if ((await button.count()) && (await button.isEnabled())) {
      await button.click();
      await expect(
        admin.getByText(
          `${action === "Approve" ? "Approved" : "Removed"} Test Onion Tart`,
        ),
      ).toBeVisible();
    }
  };
  await admin.goto("/admin");
  await logInAsAdmin(admin, email);
  await expect(admin).toHaveURL(/\/admin$/);
  // Approving clears reports, which an interrupted run can leave behind.
  await review("Remove", "PUBLISHED");
  for (const status of ["HIDDEN", "REMOVED"]) await review("Approve", status);

  const id = await recipeId(user, "Test Onion Tart");
  expect(id).toBeTruthy();
  for (const reason of ["WRONG", "OTHER"]) {
    const other = await createUser();
    const response = await fetch(`${API_URL}/recipes/${id}/reports`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${other.token}`,
        "Content-Type": "application/json",
        "X-Client-IP": ip,
        "X-Web-Api-Secret": WEB_API_SECRET,
      },
      body: JSON.stringify({ reason }),
    });
    expect(response.status).toBe(204);
  }
  await page.goto(`/recipes/${id}`);
  await page.getByRole("button", { name: "Report" }).click();
  const dialog = page.getByRole("dialog", { name: "Report this recipe" });
  const send = dialog.getByRole("button", { name: "Send report" });
  await expect(send).toBeDisabled();
  await dialog.getByText("Something's wrong or missing").click();
  await send.click();
  await expect(page.getByText("Thanks. We'll take a look.")).toBeVisible();
  await page.goto(`/recipes/${id}`);
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();

  await admin.goto("/admin/recipes?q=Test+Onion");
  await expect(admin.getByText(/Reported on .*: wrong or missing/)).toHaveCount(
    2,
  );
  await review("Approve", "HIDDEN");
  await page.goto(`/recipes/${id}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Test Onion Tart" }),
  ).toBeVisible();

  // Meat and fish have their own queue.
  await admin.goto("/admin/recipes");
  await admin.getByRole("link", { name: /^Meat and fish/ }).click();
  await expect(
    admin.getByText(/aren't on the site until you approve/),
  ).toBeVisible();

  // Held recipes say why, and aren't on the site.
  await admin.goto("/admin/recipes?status=HELD&q=Test+Pickles");
  await expect(admin.getByText(/PRESERVING/).first()).toBeVisible();
  expect(await recipeId(user, "Test Pickles")).toBeUndefined();
  await admin.context().close();
});
