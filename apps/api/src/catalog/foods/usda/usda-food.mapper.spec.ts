import fixture from "../../../../test/fixtures/fdc-branded-2517161.json";
import {
  fdcCategoryName,
  mapFdcFood,
  normalizeUnitName,
} from "./usda-food.mapper";

/** Real FDC response: Cheerios, 20 GRM serving, nutrients per 100 g. */
describe("mapFdcFood", () => {
  const mapped = mapFdcFood(fixture);
  const nutrient = (name: string) =>
    mapped.nutrients.find((n) => n.nutrientName === name);

  it("maps name, brand, category, and serving size", () => {
    expect(mapped).toMatchObject({
      categoryName: "Processed Cereal Products",
      fdcId: 2517161,
      foodName: "Cheerios Cereal",
      brandName: "Cheerios",
      serving: { amount: "20.000", unitName: "g" },
    });
  });

  it("converts per-100 g amounts to per-serving amounts", () => {
    // 641 mg/100 g × 20 g = 128.2 mg (label says 128 mg per serving).
    expect(nutrient("Potassium, K")).toEqual({
      nutrientName: "Potassium, K",
      unitName: "mg",
      amount: "128.2000",
    });
    expect(nutrient("Energy")).toMatchObject({
      unitName: "kcal",
      amount: "71.8000",
    });
    expect(nutrient("Protein")).toMatchObject({
      unitName: "g",
      amount: "2.5640",
    });
    expect(nutrient("Folic acid")).toMatchObject({ unitName: "µg" });
    expect(nutrient("Vitamin A, IU")).toMatchObject({ unitName: "IU" });
    expect(mapped.nutrients).toHaveLength(28);
  });

  it("falls back to brandOwner and handles millilitre servings", () => {
    const milk = mapFdcFood({
      fdcId: 1,
      description: " WHOLE MILK ",
      brandName: "  ",
      brandOwner: "Acme Dairy",
      servingSize: 240,
      servingSizeUnit: "MLT",
      foodNutrients: [
        { amount: 62.5, nutrient: { name: "Energy", unitName: "KCAL" } },
      ],
    });
    expect(milk).toEqual({
      fdcId: 1,
      foodName: "WHOLE MILK",
      brandName: "Acme Dairy",
      categoryName: null,
      serving: { amount: "240.000", unitName: "ml" },
      nutrients: [
        { nutrientName: "Energy", unitName: "kcal", amount: "150.0000" },
      ],
    });
  });

  it("skips nutrients when the serving isn't in grams or millilitres", () => {
    const piece = mapFdcFood({
      fdcId: 2,
      description: "Gum",
      servingSize: 1,
      servingSizeUnit: "ONZ",
      foodNutrients: [
        { amount: 5, nutrient: { name: "Energy", unitName: "kcal" } },
      ],
    });
    expect(piece.serving).toEqual({ amount: "1.000", unitName: "ONZ" });
    expect(piece.nutrients).toEqual([]);
  });

  it("imports without serving or nutrients when the serving size is missing or invalid", () => {
    for (const servingSize of [undefined, null, 0, -5, Number.NaN]) {
      const food = mapFdcFood({
        fdcId: 3,
        description: "Mystery",
        servingSize,
        servingSizeUnit: "g",
        foodNutrients: [
          { amount: 5, nutrient: { name: "Energy", unitName: "kcal" } },
        ],
      });
      expect(food.serving).toBeNull();
      expect(food.nutrients).toEqual([]);
      expect(food.brandName).toBeNull();
    }
  });

  it("drops malformed, negative, and duplicate nutrient entries", () => {
    const food = mapFdcFood({
      fdcId: 4,
      description: "Test",
      servingSize: 100,
      servingSizeUnit: "g",
      foodNutrients: [
        { amount: 1, nutrient: { name: "Protein", unitName: "g" } },
        { amount: 2, nutrient: { name: "protein", unitName: "G" } },
        { amount: -1, nutrient: { name: "Sodium, Na", unitName: "mg" } },
        { amount: null, nutrient: { name: "Iron, Fe", unitName: "mg" } },
        { amount: 3, nutrient: null },
        { amount: 4, nutrient: { name: "Energy" } },
      ],
    });
    expect(food.nutrients).toEqual([
      { nutrientName: "Protein", unitName: "g", amount: "1.0000" },
    ]);
  });
});

describe("fdcCategoryName", () => {
  it("reads brandedFoodCategory, the search-result string, or the object form", () => {
    expect(
      fdcCategoryName({ brandedFoodCategory: "Fish – Unprepared/Unprocessed" }),
    ).toBe("Fish - Unprepared/Unprocessed");
    expect(fdcCategoryName({ foodCategory: "Cereal" })).toBe("Cereal");
    expect(
      fdcCategoryName({
        foodCategory: { description: "Dairy and Egg Products" },
      }),
    ).toBe("Dairy and Egg Products");
    expect(fdcCategoryName({})).toBeNull();
  });
});

describe("normalizeUnitName", () => {
  it.each([
    ["GRM", "g"],
    ["MLT", "ml"],
    ["MG", "mg"],
    ["UG", "µg"],
    ["KCAL", "kcal"],
    ["IU", "IU"],
    ["ONZ", "ONZ"],
  ])("%s -> %s", (raw, expected) => {
    expect(normalizeUnitName(raw)).toBe(expected);
  });
});
