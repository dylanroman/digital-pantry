import { randomUUID } from "node:crypto";

import {
  FdcClient,
  UsdaUnavailableError,
} from "../src/catalog/foods/usda/fdc.client.js";
import type { FdcFood } from "../src/catalog/foods/usda/fdc.types.js";
import { FOODS, NUTRIENTS, UNITS } from "../prisma/seed-data.js";
import cheerios from "./fixtures/fdc-branded-2517161.json" with { type: "json" };
import {
  createPantry,
  createTestApp,
  registerUser,
  type RegisteredUser,
  resetDatabase,
  type TestContext,
} from "./utils/test-app.js";

/** In-memory stand-in for USDA FoodData Central (no network in tests). */
class FakeFdcClient {
  foods = new Map<number, FdcFood>();
  calls: number[] = [];
  failWith: Error | null = null;

  getFood(fdcId: number): Promise<FdcFood | null> {
    this.calls.push(fdcId);
    if (this.failWith) return Promise.reject(this.failWith);
    return Promise.resolve(this.foods.get(fdcId) ?? null);
  }
}

describe("Adding foods by USDA fdcId (e2e)", () => {
  let ctx: TestContext;
  const fdc = new FakeFdcClient();
  let user: RegisteredUser;
  let pantryId: string;

  const addByFdc = (fdcId: unknown, pantry = pantryId, quantity: unknown = 1) =>
    ctx
      .http()
      .post(`/pantries/${pantry}/foods`)
      .set(user.auth)
      .send({ fdcId, quantity });

  beforeAll(async () => {
    ctx = await createTestApp((builder) =>
      builder.overrideProvider(FdcClient).useValue(fdc),
    );
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    fdc.foods = new Map<number, FdcFood>([
      [cheerios.fdcId, cheerios],
      [
        2346404,
        {
          fdcId: 2346404,
          description: "Sweet potatoes, orange flesh, without skin, raw",
          dataType: "Foundation",
          foodCategory: { description: "Vegetables and Vegetable Products" },
          foodPortions: [
            {
              sequenceNumber: 1,
              portionDescription: "cup, cubes",
              gramWeight: 133,
            },
            {
              sequenceNumber: 2,
              portionDescription: "medium",
              gramWeight: 130,
            },
          ],
          foodNutrients: [
            { amount: 77, nutrient: { name: "Energy", unitName: "kcal" } },
            { amount: 1.58, nutrient: { name: "Protein", unitName: "g" } },
          ],
        },
      ],
      [
        9999901,
        {
          fdcId: 9999901,
          description: "Sweet potato, NFS",
          dataType: "Survey (FNDDS)",
        },
      ],
    ]);
    fdc.calls = [];
    fdc.failWith = null;
    user = await registerUser(ctx);
    pantryId = await createPantry(ctx, user);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("imports a food from USDA when it isn't in the database, then adds it", async () => {
    const res = await addByFdc(cheerios.fdcId, pantryId, "2").expect(201);
    expect(fdc.calls).toEqual([cheerios.fdcId]);
    expect(res.body.data).toMatchObject({
      quantity: "2.000",
      food: {
        sourceType: "USDA_BRANDED",
        fdcId: 2517161,
        foodName: "Cheerios Cereal",
        brand: { brandName: "Cheerios" },
        servingSize: "20.000",
        servingSizeUnit: UNITS.g,
        createdBy: null,
        lastSyncedAt: expect.any(String),
      },
    });

    // Nutrients are stored per serving and reuse the seeded nutrient rows.
    const detail = await ctx
      .http()
      .get(`/foods/${res.body.data.foodId}`)
      .set(user.auth)
      .expect(200);
    expect(detail.body.data.nutrients).toHaveLength(28);
    expect(detail.body.data.nutrients).toContainEqual({
      nutrientId: NUTRIENTS.protein.nutrientId,
      nutrientName: "Protein",
      amount: "2.5640",
      unit: UNITS.g,
    });
    expect(
      await ctx.prisma.nutrient.count({ where: { nutrientName: "Protein" } }),
    ).toBe(1);
    expect(await ctx.prisma.unit.count({ where: { unitName: "g" } })).toBe(1);
  });

  it("uses the local copy on later requests instead of calling USDA again", async () => {
    await addByFdc(cheerios.fdcId).expect(201);
    const second = await createPantry(ctx, user, "Second");
    await addByFdc(cheerios.fdcId, second).expect(201);

    expect(fdc.calls).toEqual([cheerios.fdcId]);
    expect(
      await ctx.prisma.usdaFood.count({ where: { fdcId: cheerios.fdcId } }),
    ).toBe(1);
    expect(
      await ctx.prisma.brand.count({ where: { brandName: "Cheerios" } }),
    ).toBe(1);
  });

  it("never calls USDA for foods already in the database (seeded)", async () => {
    const res = await addByFdc(FOODS.oats.fdcId).expect(201);
    expect(res.body.data.foodId).toBe(FOODS.oats.foodId);
    expect(fdc.calls).toEqual([]);
  });

  it("concurrent requests for the same new fdcId import it once", async () => {
    const other = await createPantry(ctx, user, "Other");
    const results = await Promise.all([
      addByFdc(cheerios.fdcId),
      addByFdc(cheerios.fdcId, other),
    ]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(
      await ctx.prisma.usdaFood.count({ where: { fdcId: cheerios.fdcId } }),
    ).toBe(1);
  });

  it("returns 404 when USDA has no food with that id", async () => {
    const res = await addByFdc(123456789).expect(404);
    expect(res.body.error.message).toBe("No USDA food with that fdcId");
    expect(await ctx.prisma.pantryFood.count()).toBe(0);
  });

  it("saves the barcode of an imported branded food", async () => {
    const res = await addByFdc(cheerios.fdcId).expect(201);
    expect(res.body.data.food.barcode).toBe("00016000275287");
  });

  it("imports Foundation foods with a household serving and per-serving nutrients", async () => {
    const res = await addByFdc(2346404).expect(201);
    expect(res.body.data.food).toMatchObject({
      fdcId: 2346404,
      usdaDataType: "FOUNDATION",
      foodName: "Sweet potatoes, orange flesh, without skin, raw",
      brand: null,
      category: { categoryName: "Vegetables and Vegetable Products" },
      servingSize: "130.000",
      servingSizeUnit: { unitName: "g" },
    });
    const detail = await ctx
      .http()
      .get(`/foods/${res.body.data.foodId as string}`)
      .set(user.auth)
      .expect(200);
    const amounts = Object.fromEntries(
      (
        detail.body.data.nutrients as { nutrientName: string; amount: string }[]
      ).map((n) => [n.nutrientName, n.amount]),
    );
    // 77 kcal and 1.58 g per 100 g -> per 130 g serving.
    expect(amounts).toEqual({ Energy: "100.1000", Protein: "2.0540" });
  });

  it("returns 422 for USDA datasets other than Branded, Foundation and SR Legacy", async () => {
    const res = await addByFdc(9999901).expect(422);
    expect(res.body.error).toMatchObject({
      code: "UNSUPPORTED_USDA_FOOD",
      message: expect.stringMatching(/Survey \(FNDDS\)/),
    });
  });

  it("returns 502 when USDA is unavailable, and imports nothing", async () => {
    fdc.failWith = new UsdaUnavailableError(
      "USDA FoodData Central rate limit reached",
    );
    const res = await addByFdc(cheerios.fdcId).expect(502);
    expect(res.body.error).toEqual(
      expect.objectContaining({
        code: "USDA_UNAVAILABLE",
        message: "USDA FoodData Central rate limit reached",
      }),
    );
    expect(
      await ctx.prisma.usdaFood.count({ where: { fdcId: cheerios.fdcId } }),
    ).toBe(0);
  });

  it("requires exactly one of foodId or fdcId, and a valid fdcId", async () => {
    const both = await ctx
      .http()
      .post(`/pantries/${pantryId}/foods`)
      .set(user.auth)
      .send({ foodId: FOODS.oats.foodId, fdcId: cheerios.fdcId, quantity: 1 })
      .expect(400);
    expect(both.body.error.details[0].messages[0]).toBe(
      "Provide exactly one of foodId or fdcId",
    );
    await ctx
      .http()
      .post(`/pantries/${pantryId}/foods`)
      .set(user.auth)
      .send({ quantity: 1 })
      .expect(400);
    for (const bad of [0, -1, 1.5, "2517161", 3_000_000_000]) {
      await addByFdc(bad).expect(400);
    }
    expect(fdc.calls).toEqual([]);
  });

  it("checks pantry access before contacting USDA", async () => {
    await addByFdc(cheerios.fdcId, randomUUID()).expect(404);
    expect(fdc.calls).toEqual([]);
  });

  it("records the food's USDA category, reusing the stored category", async () => {
    const res = await addByFdc(cheerios.fdcId).expect(201);
    expect(res.body.data.food.category).toEqual({
      categoryId: expect.any(String),
      categoryName: "Processed Cereal Products",
    });
    expect(
      await ctx.prisma.category.count({
        where: {
          categoryName: {
            equals: "Processed Cereal Products",
            mode: "insensitive",
          },
        },
      }),
    ).toBe(1);
  });

  it("adds a rarely used USDA category that isn't preloaded, normalized", async () => {
    fdc.foods.set(5555, {
      fdcId: 5555,
      description: "Rare Thing",
      dataType: "Branded",
      brandedFoodCategory: "Fish  Smoked/Cured",
    });
    const res = await addByFdc(5555).expect(201);
    expect(res.body.data.food.category.categoryName).toBe(
      "Fish - Smoked/Cured",
    );
  });

  it("imports without a category when USDA's value isn't a usable name", async () => {
    fdc.foods.set(5556, {
      fdcId: 5556,
      description: "Odd Thing",
      dataType: "Branded",
      brandedFoodCategory: `Includes any products that ${"x".repeat(150)}`,
    });
    const res = await addByFdc(5556).expect(201);
    expect(res.body.data.food.category).toBeNull();
  });

  it("imported foods show up in the catalog for everyone", async () => {
    await addByFdc(cheerios.fdcId).expect(201);
    const other = await registerUser(ctx);
    const res = await ctx
      .http()
      .get(`/foods?fdcId=${cheerios.fdcId}`)
      .set(other.auth)
      .expect(200);
    expect(res.body.data).toHaveLength(1);
  });
});
