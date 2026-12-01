import type { Page } from "@playwright/test";

import { barcodePhoto } from "./barcode-image";
import { createPantryViaUi, expect, test } from "./fixtures";

/** The food chosen for a receipt line (its option text, e.g. "Name · Brand (USDA)"). */
const chosenFood = (page: Page, line: string | RegExp) =>
  page
    .getByRole("combobox", {
      name: typeof line === "string" ? `Food for ${line}` : line,
    })
    .locator("option:checked");

// The API serves a small local USDA copy (apps/api/test/fixtures/
// fdc-bulk-sample) and imports from e2e/mock-fdc-server.mjs.

test("add a food by barcode number", async ({ page, user: _user }) => {
  await createPantryViaUi(page, "Barcodes");
  await page.getByRole("button", { name: "Add food" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Barcode" }).click();

  // Unknown barcode.
  await dialog
    .getByRole("textbox", { name: "Barcode number" })
    .fill("012345678905");
  await dialog.getByRole("button", { name: "Look up" }).click();
  await expect(dialog.getByText(/no branded food with barcode/)).toBeVisible();

  // Too short to be a barcode.
  await dialog.getByRole("textbox", { name: "Barcode number" }).fill("123");
  await dialog.getByRole("button", { name: "Look up" }).click();
  await expect(dialog.getByText("Enter the 6-14 digits")).toBeVisible();

  // Honey Nut Cheerios (UPC-A).
  await dialog
    .getByRole("textbox", { name: "Barcode number" })
    .fill("0 16000 12479 0");
  await dialog.getByRole("button", { name: "Look up" }).click();
  const results = dialog.getByRole("list", { name: "Barcode results" });
  await expect(results.getByText("Honey Nut Cheerios")).toBeVisible();
  await dialog.getByRole("textbox", { name: "Quantity" }).fill("2");
  await results.getByRole("button", { name: "Add Honey Nut Cheerios" }).click();
  await expect(dialog).toBeHidden();

  const card = page.getByRole("article", { name: "Honey Nut Cheerios" });
  await expect(
    card.getByRole("button", { name: /^Quantity 2\./ }),
  ).toBeVisible();
});

test("scan a receipt by pasting its lines, then again to add more", async ({
  page,
  user: _user,
}) => {
  await createPantryViaUi(page, "Weekly Shop");
  await page.getByRole("link", { name: "Scan receipt" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Scan a receipt" }),
  ).toBeVisible();

  await page.getByText("Type or paste receipt lines instead").click();
  await page
    .getByRole("textbox", { name: "Receipt lines" })
    .fill(
      [
        "RALPHS #123",
        "GV WHL MLK GAL            3.48 F",
        "SMPL TRTH ORG LG BRWN EGGS 5.49 F",
        "ZZZQX WIDGET              1.00",
        "SUBTOTAL                  9.97",
        "VISA                      9.97",
      ].join("\n"),
    );
  await page.getByRole("button", { name: "Find matches" }).click();

  const items = page.getByRole("list", { name: "Receipt items" });
  await expect(items.getByRole("listitem")).toHaveCount(3);
  await expect(chosenFood(page, "GV WHL MLK GAL")).toHaveText(
    /^Great Value Whole Milk/,
  );
  await expect(chosenFood(page, "SMPL TRTH ORG LG BRWN EGGS")).toHaveText(
    /^Organic Large Brown Eggs/,
  );
  // Nothing matched: not added unless you pick something.
  await expect(
    page.getByRole("checkbox", { name: "Add ZZZQX WIDGET" }),
  ).not.toBeChecked();

  // Search for a different food for the unmatched line.
  await page
    .getByRole("searchbox", { name: "Search foods for ZZZQX WIDGET" })
    .fill("sourdough");
  await page
    .getByRole("listitem")
    .filter({ hasText: "ZZZQX WIDGET" })
    .getByRole("button", { name: "Search", exact: true })
    .click();
  await expect(chosenFood(page, "ZZZQX WIDGET")).toHaveText(/^Sourdough Bread/);
  // ...then decide to skip it after all.
  await page.getByRole("checkbox", { name: "Add ZZZQX WIDGET" }).uncheck();

  await page
    .getByRole("textbox", { name: "Quantity for GV WHL MLK GAL" })
    .fill("2");
  await page
    .getByRole("button", { name: "Add 2 items to Weekly Shop" })
    .click();

  await expect(page).toHaveURL(/\/pantries\/[0-9a-f-]+$/);
  const milk = page.getByRole("article", { name: "Great Value Whole Milk" });
  await expect(
    milk.getByRole("button", { name: /^Quantity 2\./ }),
  ).toBeVisible();
  await expect(
    page.getByRole("article", { name: "Organic Large Brown Eggs" }),
  ).toBeVisible();
  await expect(
    page.getByRole("article", { name: "Sourdough Bread" }),
  ).toHaveCount(0);

  // Next time the same line is remembered, and adds to what's there.
  await page.getByRole("link", { name: "Scan receipt" }).click();
  await page.getByText("Type or paste receipt lines instead").click();
  await page
    .getByRole("textbox", { name: "Receipt lines" })
    .fill("GV WHL MLK GAL   3.48 F");
  await page.getByRole("button", { name: "Find matches" }).click();
  const select = page.getByRole("combobox", {
    name: "Food for GV WHL MLK GAL",
  });
  await expect(select.locator("option:checked")).toHaveText(
    /Great Value Whole Milk.*\(matched before\)/,
  );
  await expect(page.getByText("In pantry: 2 → 3")).toBeVisible();
  await page.getByRole("button", { name: "Add 1 item to Weekly Shop" }).click();
  await expect(
    milk.getByRole("button", { name: /^Quantity 3\./ }),
  ).toBeVisible();
});

test("read a receipt photo on the device with Tesseract.js", async ({
  page,
  user: _user,
}) => {
  test.slow(); // OCR runs in the browser

  // Render a receipt and photograph it (a screenshot stands in for the camera).
  await page.setViewportSize({ width: 520, height: 640 });
  await page.setContent(`
    <body style="margin:0;background:#fff">
      <pre style="font:22px/1.6 'Courier New',monospace;padding:28px;color:#111">
RALPHS
GV WHL MLK GAL            3.48 F
CHEERIOS 12OZ             3.99 F
SUBTOTAL                  7.47
TOTAL                     7.47
VISA                      7.47</pre>
    </body>`);
  const photo = await page.screenshot({ fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });

  await createPantryViaUi(page, "Photo Shop");
  await page.getByRole("link", { name: "Scan receipt" }).click();
  await page.getByLabel("Take or choose a photo").setInputFiles({
    name: "receipt.png",
    mimeType: "image/png",
    buffer: photo,
  });
  await expect(
    page.getByRole("progressbar", { name: "Reading the receipt" }),
  ).toBeVisible();

  const items = page.getByRole("list", { name: "Receipt items" });
  await expect(items).toBeVisible({ timeout: 60_000 });
  // Earlier tests may have imported these foods, or confirmed the milk line
  // ("matched before"), so check the chosen food's name, not its id.
  await expect(chosenFood(page, "GV WHL MLK GAL")).toHaveText(
    /^Great Value Whole Milk/,
  );
  // Tesseract may read "12OZ" as "120Z"; the API treats both as a size.
  await expect(chosenFood(page, /^Food for CHEERIOS 12[O0]Z$/)).toHaveText(
    /^Cheerios Cereal/,
  );
  await expect(page.getByText(/^Receipt text/)).toBeVisible();
});

test("add produce from a receipt using USDA generic foods", async ({
  page,
  user: _user,
}) => {
  await createPantryViaUi(page, "Produce");
  await page.getByRole("link", { name: "Scan receipt" }).click();
  await page.getByText("Type or paste receipt lines instead").click();
  await page
    .getByRole("textbox", { name: "Receipt lines" })
    .fill("BANANAS            0.78 F\nSTRAWB 1LB         3.99 F");
  await page.getByRole("button", { name: "Find matches" }).click();

  // A Foundation food is suggested first (or the one confirmed before).
  await expect(chosenFood(page, "BANANAS")).toHaveText(/^Bananas, .*Raw \(/);
  await expect(chosenFood(page, "STRAWB 1LB")).toHaveText(/^Strawberries, Raw/);

  // Pick the ripe bananas explicitly (Foundation also has overripe ones).
  const bananaSelect = page.getByRole("combobox", { name: "Food for BANANAS" });
  const ripe = await bananaSelect
    .locator("option", { hasText: "Bananas, Ripe and slightly ripe, Raw" })
    .first()
    .getAttribute("value");
  await bananaSelect.selectOption(ripe ?? "");
  await page.getByRole("textbox", { name: "Quantity for BANANAS" }).fill("6");
  await page.getByRole("button", { name: "Add 2 items to Produce" }).click();

  const name = "Bananas";
  const bananas = page.getByRole("article", { name, exact: true });
  await expect(
    bananas.getByRole("button", { name: /^Quantity 6\./ }),
  ).toBeVisible();
  await expect(bananas.getByText("USDA generic")).toBeVisible();
  await expect(bananas.getByText("Fruits and Fruit Juices")).toBeVisible();
  await expect(bananas.getByText("Serving: 115 g")).toBeVisible();

  // Nutrition came from the local copy (98 kcal per 100 g -> 115 g "Peeled").
  await bananas
    .getByRole("button", { name: `Nutrition and details for ${name}` })
    .click();
  const details = page.getByRole("dialog");
  await expect(details.getByText("Foundation Foods")).toBeVisible();
  await expect(
    details.getByRole("row", { name: /Energy 112\.7/ }),
  ).toBeVisible();
});

test("foods have short names, and show their attributes when pressed", async ({
  page,
  user: _user,
}) => {
  await createPantryViaUi(page, "Short Names");
  const chicken = "Chicken Breast (Boneless, Skinless, Raw)";
  const addUsda = async (search: string, name: string) => {
    await page.getByRole("button", { name: "Add food" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("searchbox", { name: "Search USDA foods" })
      .fill(search);
    await dialog.getByRole("button", { name: "Search", exact: true }).click();
    await dialog
      .getByRole("button", { name: `Add ${name}`, exact: true })
      .click();
    await expect(dialog).toBeHidden();
  };
  await addUsda("chicken breast", chicken);
  const card = page.getByRole("article", {
    name: "Chicken Breast",
    exact: true,
  });
  await expect(card).toBeVisible();
  await expect(card.getByText("Boneless")).toHaveCount(0);

  // Anywhere on the card that isn't another button.
  const box = await card.boundingBox();
  await card.click({ position: { x: 12, y: (box?.height ?? 20) - 8 } });
  const details = page.getByRole("dialog", { name: "Chicken Breast" });
  await expect(
    details.getByRole("list", { name: "Attributes" }).getByRole("listitem"),
  ).toHaveText(["Boneless", "Skinless", "Raw"]);
  await expect(
    details.getByText("Chicken, breast, boneless, skinless, raw"),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  // The card's other buttons still work, and the keyboard opens it too.
  await card.getByRole("button", { name: "Add 1 Chicken Breast" }).click();
  await expect(
    card.getByRole("button", { name: /^Quantity 2\./ }),
  ).toBeVisible();
  await expect(details).toBeHidden();
  await card
    .getByRole("button", { name: "Chicken Breast", exact: true })
    .press("Enter");
  await expect(details).toBeVisible();
  await page.keyboard.press("Escape");

  // Found by the short name, here and in the catalog.
  await page
    .getByRole("searchbox", { name: "Search this pantry" })
    .fill("chicken breast");
  await expect(card).toBeVisible();
  await page.getByRole("searchbox", { name: "Search this pantry" }).fill("");

  // Foods with the same short name show their attributes to tell them apart.
  await addUsda("bananas overripe", "Bananas (Overripe, Raw)");
  await expect(
    page.getByRole("article", { name: "Bananas", exact: true }),
  ).toBeVisible();
  await addUsda("bananas", "Bananas (Ripe and slightly ripe, Raw)");
  for (const name of [
    "Bananas (Overripe)",
    "Bananas (Ripe and slightly ripe)",
  ]) {
    await expect(
      page.getByRole("article", { name, exact: true }),
    ).toBeVisible();
  }

  await page.goto("/foods?q=chicken+breast");
  await page
    .getByRole("button", { name: "Chicken Breast", exact: true })
    .click();
  await expect(
    details.getByRole("list", { name: "Attributes" }).getByRole("listitem"),
  ).toHaveText(["Boneless", "Skinless", "Raw"]);
  await page.keyboard.press("Escape");

  // And on the grocery list.
  await page.goto("/pantries");
  await page
    .getByRole("link", { name: /Short Names/ })
    .first()
    .click();
  await card
    .getByRole("button", { name: "Remove Chicken Breast from this pantry" })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Remove", exact: true })
    .click();
  await expect(card).toBeHidden();
  await page.goto("/grocery-list");
  await page.getByRole("button", { name: "Details of Chicken Breast" }).click();
  await expect(details.getByText("Skinless", { exact: true })).toBeVisible();
});

test("USDA search shows Foundation foods first for produce", async ({
  page,
  user: _user,
}) => {
  await createPantryViaUi(page, "Search Produce");
  await page.getByRole("button", { name: "Add food" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("searchbox", { name: "Search USDA foods" })
    .fill("banana");
  await dialog.getByRole("button", { name: "Search", exact: true }).click();
  const first = dialog
    .getByRole("list", { name: "USDA search results" })
    .getByRole("listitem")
    .first();
  // Foundation Foods first.
  await expect(first).toContainText(/Bananas.*Raw/);
  await expect(first.getByTitle(/^USDA Foundation Foods/)).toHaveText(
    "Generic",
  );
});

test("scan a package to use one, then to remove it", async ({
  page,
  user: _user,
}) => {
  await createPantryViaUi(page, "Snack Shelf");
  // Add 2 boxes by barcode.
  await page.getByRole("button", { name: "Add food" }).first().click();
  const add = page.getByRole("dialog");
  await add.getByRole("tab", { name: "Barcode" }).click();
  await add
    .getByRole("textbox", { name: "Barcode number" })
    .fill("016000124790");
  await add.getByRole("button", { name: "Look up" }).click();
  await add.getByRole("textbox", { name: "Quantity" }).fill("2");
  await add.getByRole("button", { name: "Add Honey Nut Cheerios" }).click();
  await expect(add).toBeHidden();
  const card = page.getByRole("article", { name: "Honey Nut Cheerios" });
  await expect(
    card.getByRole("button", { name: /^Quantity 2\./ }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove items" }).click();
  const dialog = page.getByRole("dialog", { name: "Use or remove items" });
  // Barcode is the first tab.
  await expect(dialog.getByRole("tab", { name: "Barcode" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const scan = async (code: string) => {
    await dialog.getByRole("textbox", { name: "Barcode number" }).fill(code);
    await dialog.getByRole("button", { name: "Look up" }).click();
  };

  // Not in this pantry.
  await scan("012345678905");
  await expect(
    dialog.getByText(/Nothing in Snack Shelf has barcode/),
  ).toBeVisible();

  // Use one box.
  await scan("016000124790");
  const scanned = dialog.getByRole("list", { name: "Scanned items" });
  await expect(scanned.getByText("In pantry: 2")).toBeVisible();
  await scanned
    .getByRole("button", { name: "Use 1 Honey Nut Cheerios" })
    .click();
  await expect(scanned.getByText("In pantry: 1")).toBeVisible();

  // Scan it again and remove it.
  await scan("16000124790"); // without the leading zero
  await expect(scanned.getByText("In pantry: 1")).toBeVisible();
  await scanned
    .getByRole("button", { name: "Remove Honey Nut Cheerios from the pantry" })
    .click();
  await expect(scanned.getByText("Removed from the pantry")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
});

test("scan barcode photos taken from different distances and angles", async ({
  page,
  user: _user,
}) => {
  await createPantryViaUi(page, "Photo Barcodes");
  await page.getByRole("button", { name: "Add food" }).first().click();
  const dialog = page.getByRole("dialog");
  // Phone-sized photos (4032×3024) where the barcode is small in the frame.
  for (const options of [
    { module: 3 }, // arm's length
    { module: 2 }, // farther away
    { module: 3, rotate: 90 as const }, // sideways
    { module: 3, blur: 2 }, // slightly out of focus
  ]) {
    await dialog.getByRole("tab", { name: "My catalog" }).click();
    await dialog.getByRole("tab", { name: "Barcode" }).click();
    await dialog.getByLabel("Scan a photo").setInputFiles({
      name: "barcode.jpg",
      mimeType: "image/jpeg",
      buffer: await barcodePhoto(page, "016000124790", options),
    });
    // UPC-A shown as 12 digits even when read as EAN-13.
    await expect(dialog.getByText("Barcode 016000124790")).toBeVisible({
      timeout: 15_000,
    });
  }
  await expect(
    dialog
      .getByRole("list", { name: "Barcode results" })
      .getByText("Honey Nut Cheerios"),
  ).toBeVisible();
});
