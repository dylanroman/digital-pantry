import { toFoodDetailDto, toFoodSummaryDto } from "./food.dto.js";

const CREATED_AT = new Date("2026-10-25T12:00:00.000Z");

describe("food mappers", () => {
  it("maps a minimal user-defined food with null optional fields", () => {
    expect(
      toFoodSummaryDto({
        foodId: "f1",
        sourceType: "USER_DEFINED",
        foodName: "Leftover Chili",
        createdAt: CREATED_AT,
        usdaFood: null,
        userFood: { createdBy: "u1" },
        foodBrand: null,
        foodCategory: null,
        barcode: null,
        servingSize: null,
      }),
    ).toEqual({
      foodId: "f1",
      sourceType: "USER_DEFINED",
      fdcId: null,
      usdaDataType: null,
      barcode: null,
      foodName: "Leftover Chili",
      brand: null,
      category: null,
      servingSize: null,
      servingSizeUnit: null,
      lastSyncedAt: null,
      createdBy: "u1",
      createdAt: CREATED_AT.toISOString(),
    });
  });

  it("maps a USDA food with brand, serving size, and nutrients", () => {
    const dto = toFoodDetailDto({
      foodId: "f2",
      sourceType: "USDA_BRANDED",
      foodName: "Oats",
      createdAt: CREATED_AT,
      usdaFood: { fdcId: 123, dataType: "BRANDED", lastSyncedAt: CREATED_AT },
      userFood: null,
      foodBrand: { brand: { brandId: "b1", brandName: "Acme" } },
      foodCategory: { category: { categoryId: "c1", categoryName: "Cereal" } },
      barcode: { gtin: "00016000275263" },
      servingSize: { amount: "40", unit: { unitId: "g", unitName: "g" } },
      nutrients: [
        {
          amount: "5",
          nutrient: {
            nutrientId: "n1",
            nutrientName: "Protein",
            unit: { unitId: "g", unitName: "g" },
          },
        },
      ],
    });
    expect(dto).toMatchObject({
      fdcId: 123,
      usdaDataType: "BRANDED",
      servingSize: "40.000",
      servingSizeUnit: { unitId: "g", unitName: "g" },
      brand: { brandId: "b1", brandName: "Acme" },
      barcode: "00016000275263",
      category: { categoryId: "c1", categoryName: "Cereal" },
      lastSyncedAt: CREATED_AT.toISOString(),
      nutrients: [{ nutrientId: "n1", amount: "5.0000" }],
    });
  });
});
