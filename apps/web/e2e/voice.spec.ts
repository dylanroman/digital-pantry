import type { Page } from "@playwright/test";

import { createPantryViaUi, expect, test } from "./fixtures";

/**
 * Replaces the browser's speech recognition with a fake that "hears" each
 * queued phrase in turn. A phrase starting with "!" is an error code.
 */
async function fakeSpeech(page: Page, phrases: string[]) {
  await page.addInitScript((queue: string[]) => {
    class FakeRecognition {
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        const text = queue.shift() ?? "";
        if (text.startsWith("!")) {
          setTimeout(() => {
            this.onerror?.({ error: text.slice(1) });
            this.onend?.();
          }, 50);
          return;
        }
        const result = (transcript: string, isFinal: boolean) => ({
          results: [{ isFinal, 0: { transcript }, length: 1 }],
        });
        const partial = text.split(" ").slice(0, 2).join(" ");
        setTimeout(() => this.onresult?.(result(partial, false)), 50);
        setTimeout(() => {
          this.onresult?.(result(text, true));
          this.onend?.();
        }, 300);
      }
      stop() {}
      abort() {}
    }
    Object.assign(window, {
      SpeechRecognition: FakeRecognition,
      webkitSpeechRecognition: FakeRecognition,
    });
  }, phrases);
}

async function noSpeech(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    delete w.SpeechRecognition;
    delete w.webkitSpeechRecognition;
  });
}

async function addFromCatalog(
  page: Page,
  search: string,
  name: string,
  quantity: string,
) {
  await page.getByRole("button", { name: "Add food" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "My catalog" }).click();
  await dialog
    .getByRole("searchbox", { name: "Search your catalog" })
    .fill(search);
  await dialog.getByRole("textbox", { name: "Quantity" }).fill(quantity);
  await dialog
    .getByRole("button", { name: `Add ${name}`, exact: true })
    .click();
  await expect(dialog).toBeHidden();
}

const quantity = (page: Page, name: string, value: string) =>
  expect(
    page
      .getByRole("article", { name })
      .getByRole("button", { name: new RegExp(`^Quantity ${value}\\.`) }),
  ).toBeVisible();

/** Opens the Voice tab of Add food or of Remove items. */
async function openVoice(page: Page, mode: "add" | "remove") {
  await page
    .getByRole("button", { name: mode === "add" ? "Add food" : "Remove items" })
    .first()
    .click();
  const dialog = page.getByRole("dialog", {
    name: mode === "add" ? "Add food" : "Use or remove items",
  });
  await dialog.getByRole("tab", { name: "Voice" }).click();
  return dialog;
}

test("add several foods by voice", async ({ page, user: _user }) => {
  await fakeSpeech(page, [
    "I bought 2 eggs, a carton of whole milk and 3 bananas",
  ]);
  await createPantryViaUi(page, "Voice Pantry");
  await addFromCatalog(page, "eggs", "Large Eggs", "6");

  const dialog = await openVoice(page, "add");
  // Each item gets its own quantity, so the dialog's Quantity field is hidden.
  await expect(
    dialog.getByRole("textbox", { name: "Quantity", exact: true }),
  ).toBeHidden();
  await dialog.getByRole("button", { name: "Speak" }).click();
  await expect(
    dialog.getByRole("textbox", { name: "What did you buy?" }),
  ).toHaveValue("I bought 2 eggs, a carton of whole milk and 3 bananas");

  const list = dialog.getByRole("list", { name: "Items to add" });
  // Eggs already in the pantry come first, so they're topped up.
  const eggs = list.getByRole("combobox", { name: /2 eggs/ });
  await expect(eggs.locator("option:checked")).toHaveText(
    "Large Eggs · Sunrise Farms (in pantry)",
  );
  await expect(
    list.getByRole("textbox", { name: /Quantity for .*2 eggs/ }),
  ).toHaveValue("2");
  await expect(list.getByText("In pantry: 6 → 8")).toBeVisible();
  await expect(
    list
      .getByRole("combobox", { name: /whole milk/ })
      .locator("option:checked"),
  ).toHaveText(/milk/i);
  await expect(
    list.getByRole("combobox", { name: /bananas/ }).locator("option:checked"),
  ).toHaveText(/banana/i);
  await expect(
    list.getByRole("textbox", { name: /Quantity for .*bananas/ }),
  ).toHaveValue("3");

  await dialog.getByRole("button", { name: "Add 3 items" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Added 3 items to Voice Pantry")).toBeVisible();
  await quantity(page, "Large Eggs", "8");
  await expect(
    page
      .getByRole("list", { name: "Foods in this pantry" })
      .getByRole("listitem"),
  ).toHaveCount(3);
});

test("items said without 'and', and a food that only partly matches", async ({
  page,
  user: _user,
}) => {
  await fakeSpeech(page, ["add two bananas one whole milk one truffle oil"]);
  await createPantryViaUi(page, "Run-on Pantry");
  const dialog = await openVoice(page, "add");
  await dialog.getByRole("button", { name: "Speak" }).click();

  const list = dialog.getByRole("list", { name: "Items to add" });
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(list.getByText("Heard “add two bananas”")).toBeVisible();
  await expect(
    list.getByRole("textbox", { name: /Quantity for .*two bananas/ }),
  ).toHaveValue("2");
  await expect(list.getByText("Heard “one whole milk”")).toBeVisible();
  // Only "oil" matches (the sample has no truffle oil), so it isn't ticked.
  // Nothing confirms this phrase, or it would be suggested next time.
  const truffle = list.getByRole("listitem").filter({ hasText: "truffle oil" });
  await expect(
    truffle.getByRole("combobox").locator("option:checked"),
  ).toHaveText(/oil/i);
  await expect(truffle.getByRole("checkbox")).not.toBeChecked();
  await expect(truffle.getByText("The closest match we found.")).toBeVisible();

  await dialog.getByRole("button", { name: "Add 2 items" }).click();
  await expect(page.getByText("Added 2 items to Run-on Pantry")).toBeVisible();

  await expect(
    page
      .getByRole("list", { name: "Foods in this pantry" })
      .getByRole("listitem"),
  ).toHaveCount(2);
});

test("remove several foods by voice", async ({ page, user: _user }) => {
  await fakeSpeech(page, [
    "!not-allowed",
    "I used two eggs, half the milk and threw out the banana",
  ]);
  await createPantryViaUi(page, "Voice Kitchen");
  await addFromCatalog(page, "eggs", "Large Eggs", "12");
  await addFromCatalog(page, "milk", "Whole Milk", "2");
  await addFromCatalog(page, "banana", "Banana", "6");

  const dialog = await openVoice(page, "remove");

  // A blocked microphone explains what to do.
  await dialog.getByRole("button", { name: "Speak" }).click();
  await expect(dialog.getByText(/Microphone access is blocked/)).toBeVisible();

  await dialog.getByRole("button", { name: "Speak" }).click();
  await expect(
    dialog.getByRole("textbox", { name: "What did you use or throw out?" }),
  ).toHaveValue("I used two eggs, half the milk and threw out the banana");

  const list = dialog.getByRole("list", { name: "Items to update" });
  const eggs = list.getByRole("combobox", { name: /two eggs/ });
  await expect(eggs).toHaveValue(/.+/);
  await expect(eggs.locator("option:checked")).toHaveText(
    "Large Eggs (12 in pantry)",
  );
  await expect(
    list.getByRole("textbox", { name: /Amount for .*two eggs/ }),
  ).toHaveValue("2");
  await expect(list.getByText("In pantry: 12 → 10")).toBeVisible();
  // Half of 2.
  await expect(
    list.getByRole("textbox", { name: /Amount for .*half the milk/ }),
  ).toHaveValue("1");
  await expect(list.getByText("Removes Banana from the pantry")).toBeVisible();

  await dialog.getByRole("button", { name: "Update 3 items" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByText(
      /Updated Voice Kitchen: Used 2 Large Eggs, used 1 Whole Milk, removed Banana/,
    ),
  ).toBeVisible();
  await quantity(page, "Large Eggs", "10");
  await quantity(page, "Whole Milk", "1");
  await expect(page.getByRole("article", { name: "Banana" })).toHaveCount(0);
});

test("type what you used, and fix the matches", async ({
  page,
  user: _user,
}) => {
  await noSpeech(page);
  await createPantryViaUi(page, "Typed Kitchen");
  await addFromCatalog(page, "eggs", "Large Eggs", "6");
  await addFromCatalog(page, "oats", "Rolled Oats", "2");

  // Typed in Add food: "ate" sounds like removing, so it points to Remove.
  const add = await openVoice(page, "add");
  await expect(
    add.getByText(/Voice input isn't available in this browser/),
  ).toBeVisible();
  await expect(add.getByRole("button", { name: "Speak" })).toHaveCount(0);
  await add
    .getByRole("textbox", { name: "What did you buy?" })
    .fill("ate some oatmeal and 2 eggs");
  await add.getByRole("button", { name: "Find items" }).click();
  await expect(
    add.getByText(/That sounds like removing items\. .*Remove items/),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(add).toBeHidden();

  const dialog = await openVoice(page, "remove");
  await dialog
    .getByRole("textbox", { name: "What did you use or throw out?" })
    .fill("ate some oatmeal and 2 eggs");
  await dialog.getByRole("button", { name: "Find items" }).click();

  const list = dialog.getByRole("list", { name: "Items to update" });
  // "oatmeal" isn't a name in the pantry: choose it by hand.
  const oatmeal = list.getByRole("combobox", { name: /oatmeal/ });
  await expect(oatmeal.locator("option:checked")).toHaveText(
    "Not in this pantry: choose an item",
  );
  await expect(
    dialog.getByRole("button", { name: "Update 1 item" }),
  ).toBeVisible();
  await oatmeal.selectOption({ label: "Rolled Oats (2 in pantry)" });
  await list.getByRole("checkbox", { name: "All of it" }).first().check();
  await expect(
    list.getByText("Removes Rolled Oats from the pantry"),
  ).toBeVisible();

  // Change the amount: more than there is can't be typed as a mistake.
  const eggAmount = list.getByRole("textbox", { name: /Amount for .*2 eggs/ });
  await eggAmount.fill("");
  await expect(list.getByText("Enter an amount, like 1 or 0.5.")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Update 2 items" }),
  ).toBeDisabled();
  await eggAmount.fill("3");
  await expect(list.getByText("In pantry: 6 → 3")).toBeVisible();

  await dialog.getByRole("button", { name: "Update 2 items" }).click();
  await expect(dialog).toBeHidden();
  await quantity(page, "Large Eggs", "3");
  await expect(page.getByRole("article", { name: "Rolled Oats" })).toHaveCount(
    0,
  );
});
