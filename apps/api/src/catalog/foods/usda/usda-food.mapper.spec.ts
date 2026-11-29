import fixture from "../../../../test/fixtures/fdc-branded-2517161.json" with { type: "json" };
import {
  fdcCategoryName,
  mapFdcFood,
  normalizeUnitName,
  toUsdaDataType,
} from "./usda-food.mapper.js";

/** Real FDC response: Cheerios, 20 GRM serving, nutrients per 100 g. */
describe("mapFdcFood", () => {
  const mapped = mapFdcFood(fixture);
  const nutrient = (name: string) =>
    mapped.nutrients.find((n) => n.nutrientName === name);

  it("keeps the barcode as a 14-digit GTIN", () => {
    expect(mapped.gtin).toBe("00016000275287");
    expect(
      mapFdcFood({ fdcId: 1, description: "X", gtinUpc: "16000275287" }).gtin,
    ).toBe("00016000275287");
    expect(
      mapFdcFood({ fdcId: 1, description: "X", gtinUpc: "" }).gtin,
    ).toBeNull();
  });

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
      dataType: "BRANDED",
      foodName: "WHOLE MILK",
      gtin: null,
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

  describe("Foundation and SR Legacy foods", () => {
    const banana = {
      fdcId: 173944,
      description: "Bananas, raw",
      dataType: "SR Legacy",
      brandOwner: "should be ignored",
      foodCategory: { description: "Fruits and Fruit Juices" },
      foodPortions: [
        { sequenceNumber: 1, modifier: "cup, mashed", gramWeight: 225 },
        {
          sequenceNumber: 5,
          modifier: 'medium (7" to 7-7/8" long)',
          gramWeight: 118,
        },
        { sequenceNumber: 8, modifier: "NLEA serving", gramWeight: 126 },
      ],
      foodNutrients: [
        { amount: 89, nutrient: { name: "Energy", unitName: "KCAL" } },
        { amount: 358, nutrient: { name: "Potassium, K", unitName: "MG" } },
        {
          amount: 0.93,
          nutrient: { name: "Specific Gravity", unitName: "SP_GR" },
        },
      ],
    };

    it("uses a medium portion as the serving and converts per-100 g amounts", () => {
      expect(mapFdcFood(banana)).toEqual({
        fdcId: 173944,
        dataType: "SR_LEGACY",
        foodName: "Bananas, raw",
        gtin: null,
        brandName: null,
        categoryName: "Fruits and Fruit Juices",
        serving: { amount: "118.000", unitName: "g" },
        nutrients: [
          { nutrientName: "Energy", unitName: "kcal", amount: "105.0200" },
          { nutrientName: "Potassium, K", unitName: "mg", amount: "422.4400" },
        ],
      });
    });

    it("falls back to a standard serving, the first portion, then 100 g", () => {
      const serving = (portions: object[]) =>
        mapFdcFood({
          ...banana,
          dataType: "Foundation",
          foodPortions: portions,
        }).serving;
      expect(
        serving([
          { sequenceNumber: 1, modifier: "cup", gramWeight: 150 },
          {
            sequenceNumber: 2,
            portionDescription: "NLEA serving",
            gramWeight: 126,
          },
        ]),
      ).toEqual({ amount: "126.000", unitName: "g" });
      expect(
        serving([
          { sequenceNumber: 2, portionDescription: "Peeled", gramWeight: 115 },
          { sequenceNumber: 1, portionDescription: "Bad", gramWeight: 0 },
        ]),
      ).toEqual({ amount: "115.000", unitName: "g" });
      expect(serving([])).toEqual({ amount: "100.000", unitName: "g" });
    });
  });

  it("maps FDC dataType strings and rejects other datasets", () => {
    expect(toUsdaDataType("Branded")).toBe("BRANDED");
    expect(toUsdaDataType("SR Legacy")).toBe("SR_LEGACY");
    expect(toUsdaDataType("foundation_food")).toBe("FOUNDATION");
    expect(toUsdaDataType("Survey (FNDDS)")).toBeNull();
    expect(toUsdaDataType(undefined)).toBeNull();
  });
});
