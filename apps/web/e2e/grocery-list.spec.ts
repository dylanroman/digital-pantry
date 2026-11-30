import { createPantryViaUi, expect, test } from "./fixtures";

test("removed foods go on the grocery list", async ({ page, user: _user }) => {
  const add = async (search: string, name: string) => {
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
    await expect(page.getByRole("article", { name })).toBeVisible();
  };
  const remove = async (name: string) => {
    await page
      .getByRole("article", { name })
      .getByRole("button", { name: /^Remove/ })
      .click();
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.getByRole("article", { name })).toHaveCount(0);
  };
  const openTab = (name: string) =>
    page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name })
      .click();

  await openTabFromHome();
  await expect(
    page.getByRole("heading", { name: "Nothing to buy" }),
  ).toBeVisible();

  // Remove two, and use up a third.
  await createPantryViaUi(page, "Home Kitchen");
  const pantryUrl = page.url();
  await add("eggs", "Large Eggs");
  await add("oats", "Rolled Oats");
  await add("milk", "Whole Milk");
  await remove("Large Eggs");
  await remove("Rolled Oats");
  await page
    .getByRole("article", { name: "Whole Milk" })
    .getByRole("button", { name: /^Use the last of/ })
    .click();
  await page.getByRole("button", { name: "Use it up" }).click();
  await expect(page.getByRole("article")).toHaveCount(0);

  await openTab("Grocery list");
  const list = page.getByRole("list", { name: "Groceries for Home Kitchen" });
  await expect(list.getByRole("listitem")).toHaveCount(3);

  // Checking an item is saved.
  const eggs = list.getByRole("checkbox", { name: /Large Eggs/ });
  await eggs.check();
  const saved = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );
  await list.getByRole("checkbox", { name: /Rolled Oats/ }).check();
  await saved;
  await list.getByRole("checkbox", { name: /Rolled Oats/ }).uncheck();
  await expect(async () => {
    await page.reload();
    await expect(eggs).toBeChecked({ timeout: 1000 });
    await expect(
      list.getByRole("checkbox", { name: /Rolled Oats/ }),
    ).not.toBeChecked({ timeout: 1000 });
  }).toPass();

  // Remove one item.
  await list
    .getByRole("button", { name: "Remove Large Eggs from the grocery list" })
    .click();
  await expect(list.getByRole("listitem")).toHaveCount(2);

  // Adding a food back takes it off the list.
  await page.goto(pantryUrl);
  await add("milk", "Whole Milk");
  await openTab("Grocery list");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByText("Rolled Oats")).toBeVisible();

  // Remove all asks first.
  const removeAll = page.getByRole("button", { name: /^Remove all from/ });
  await removeAll.click();
  await page.getByRole("button", { name: "Keep them" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await removeAll.click();
  await page.getByRole("button", { name: "Remove all", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Nothing to buy" }),
  ).toBeVisible();
  // The pantry isn't affected.
  await page.goto(pantryUrl);
  await expect(page.getByRole("article", { name: "Whole Milk" })).toBeVisible();

  async function openTabFromHome() {
    await page.goto("/pantries");
    await openTab("Grocery list");
  }
});
