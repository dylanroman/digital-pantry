import { categoryKey, normalizeCategoryName } from "./category-name.js";

describe("normalizeCategoryName", () => {
  it.each([
    ["Cheese", "Cheese"],
    ["  Cereal ", "Cereal"],
    ["Fish – Unprepared/Unprocessed", "Fish - Unprepared/Unprocessed"],
    ["Fish  Unprepared/Unprocessed", "Fish - Unprepared/Unprocessed"],
    ["Fish - Unprepared/Unprocessed", "Fish - Unprepared/Unprocessed"],
    ["Baby/Infant  Foods/Beverages", "Baby/Infant - Foods/Beverages"],
    [
      "Meat/Poultry/Other Animals Sausages – Prepared/Processed",
      "Meat/Poultry/Other Animals Sausages - Prepared/Processed",
    ],
    ["Pre-Packaged Fruit & Vegetables", "Pre-Packaged Fruit & Vegetables"],
    [
      "Popcorn, Peanuts, Seeds & Related Snacks",
      "Popcorn, Peanuts, Seeds & Related Snacks",
    ],
    [
      "Cereals Products - Ready to Eat (Shelf Stable)",
      "Cereals Products - Ready to Eat (Shelf Stable)",
    ],
  ])("%p -> %p", (raw, expected) => {
    expect(normalizeCategoryName(raw)).toBe(expected);
  });

  it("rejects blanks and pasted classification definitions", () => {
    expect(normalizeCategoryName("")).toBeNull();
    expect(normalizeCategoryName("   ")).toBeNull();
    expect(normalizeCategoryName(null)).toBeNull();
    expect(
      normalizeCategoryName(`Includes any products that ${"x".repeat(120)}`),
    ).toBeNull();
  });

  it("matches case-insensitively", () => {
    expect(categoryKey("Canned Tuna")).toBe(categoryKey("CANNED TUNA"));
  });
});
