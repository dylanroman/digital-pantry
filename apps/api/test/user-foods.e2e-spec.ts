import { randomUUID } from "node:crypto";

import { BRANDS, FOODS, NUTRIENTS, UNITS } from "../prisma/seed-data.js";
import {
  addMember,
  createPantry,
  createTestApp,
  registerUser,
  type RegisteredUser,
  resetDatabase,
  type TestContext,
} from "./utils/test-app.js";

describe("User-defined foods (e2e)", () => {
  let ctx: TestContext;
  let alice: RegisteredUser;
  let bob: RegisteredUser;

  const createFood = (user: RegisteredUser, body: Record<string, unknown>) =>
    ctx.http().post("/foods").set(user.auth).send(body);

  const createMinimal = async (
    user: RegisteredUser,
    foodName = "Leftover Chili",
  ) => {
    const res = await createFood(user, { foodName }).expect(201);
    return res.body.data.foodId as string;
  };

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    alice = await registerUser(ctx, { firstName: "Alice" });
    bob = await registerUser(ctx, { firstName: "Bob" });
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe("POST /foods", () => {
    it("creates a minimal food with only a name", async () => {
      const res = await createFood(alice, {
        foodName: "  Leftover Chili ",
      }).expect(201);
      expect(res.body.data).toEqual({
        foodId: expect.any(String),
        sourceType: "USER_DEFINED",
        fdcId: null,
        usdaDataType: null,
        foodName: "Leftover Chili",
        brand: null,
        barcode: null,
        category: null,
        servingSize: null,
        servingSizeUnit: null,
        lastSyncedAt: null,
        createdBy: alice.userId,
        createdAt: expect.any(String),
        nutrients: [],
      });
    });

    it("creates a food with brand, serving size, and nutrients", async () => {
      const res = await createFood(alice, {
        foodName: "Grandma's Granola",
        brandId: BRANDS.generic.brandId,
        servingSize: 55,
        servingSizeUnitId: UNITS.g.unitId,
        nutrients: [
          { nutrientId: NUTRIENTS.energy.nutrientId, amount: 240 },
          { nutrientId: NUTRIENTS.protein.nutrientId, amount: "6.25" },
        ],
      }).expect(201);

      expect(res.body.data).toMatchObject({
        sourceType: "USER_DEFINED",
        brand: BRANDS.generic,
        servingSize: "55.000",
        servingSizeUnit: UNITS.g,
        nutrients: [
          {
            nutrientId: NUTRIENTS.energy.nutrientId,
            amount: "240.0000",
            unit: UNITS.kcal,
          },
          {
            nutrientId: NUTRIENTS.protein.nutrientId,
            amount: "6.2500",
            unit: UNITS.g,
          },
        ],
      });
    });

    it("rejects USDA-only and server-managed fields", async () => {
      for (const field of [
        { fdcId: 123 },
        { sourceType: "USDA_BRANDED" },
        { createdBy: bob.userId },
        { lastSyncedAt: new Date().toISOString() },
      ]) {
        const res = await createFood(alice, {
          foodName: "Hack",
          ...field,
        }).expect(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
      }
      expect(
        await ctx.prisma.food.count({ where: { sourceType: "USER_DEFINED" } }),
      ).toBe(0);
    });

    it("validates names, serving size, and nutrients", async () => {
      await createFood(alice, {}).expect(400);
      await createFood(alice, { foodName: "   " }).expect(400);
      await createFood(alice, { foodName: "x".repeat(201) }).expect(400);
      await createFood(alice, {
        foodName: "A",
        servingSize: 0,
        servingSizeUnitId: UNITS.g.unitId,
      }).expect(400);
      await createFood(alice, {
        foodName: "A",
        servingSize: -1,
        servingSizeUnitId: UNITS.g.unitId,
      }).expect(400);

      const pair = await createFood(alice, {
        foodName: "A",
        servingSize: 10,
      }).expect(400);
      expect(pair.body.error.details[0].field).toBe("servingSize");
      await createFood(alice, {
        foodName: "A",
        servingSizeUnitId: UNITS.g.unitId,
      }).expect(400);

      const dup = await createFood(alice, {
        foodName: "A",
        nutrients: [
          { nutrientId: NUTRIENTS.energy.nutrientId, amount: 1 },
          { nutrientId: NUTRIENTS.energy.nutrientId, amount: 2 },
        ],
      }).expect(400);
      expect(dup.body.error.details[0].messages[0]).toMatch(
        /same nutrientId twice/,
      );

      const nested = await createFood(alice, {
        foodName: "A",
        nutrients: [{ nutrientId: NUTRIENTS.energy.nutrientId, amount: -1 }],
      }).expect(400);
      expect(nested.body.error.details[0].field).toBe("nutrients.0.amount");
    });

    it("returns 404 for unknown brand, unit, or nutrient", async () => {
      const brand = await createFood(alice, {
        foodName: "A",
        brandId: randomUUID(),
      }).expect(404);
      expect(brand.body.error.message).toBe("Brand not found");
      const unit = await createFood(alice, {
        foodName: "A",
        servingSize: 1,
        servingSizeUnitId: randomUUID(),
      }).expect(404);
      expect(unit.body.error.message).toBe("Unit not found");
      const nutrient = await createFood(alice, {
        foodName: "A",
        nutrients: [{ nutrientId: randomUUID(), amount: 1 }],
      }).expect(404);
      expect(nutrient.body.error.message).toBe("Nutrient not found");
    });
  });

  describe("visibility", () => {
    it("user-defined foods are private to their creator until shared through a pantry", async () => {
      const foodId = await createMinimal(alice, "Secret Sauce");

      await ctx.http().get(`/foods/${foodId}`).set(alice.auth).expect(200);
      await ctx.http().get(`/foods/${foodId}`).set(bob.auth).expect(404);

      const bobList = await ctx
        .http()
        .get("/foods?pageSize=100")
        .set(bob.auth)
        .expect(200);
      expect(bobList.body.meta.totalItems).toBe(8); // seeded USDA foods only

      // Bob can't add Alice's private food to his pantry either.
      const bobPantry = await createPantry(ctx, bob, "Bob's");
      await ctx
        .http()
        .post(`/pantries/${bobPantry}/foods`)
        .set(bob.auth)
        .send({ foodId, quantity: 1 })
        .expect(404);
    });

    it("pantry members can see (but not edit) foods added to a shared pantry", async () => {
      const foodId = await createMinimal(alice, "Secret Sauce");
      const pantryId = await createPantry(ctx, alice, "Shared");
      await addMember(ctx, alice, bob, pantryId);
      await ctx
        .http()
        .post(`/pantries/${pantryId}/foods`)
        .set(alice.auth)
        .send({ foodId, quantity: "2" })
        .expect(201);

      const inPantry = await ctx
        .http()
        .get(`/pantries/${pantryId}/foods`)
        .set(bob.auth)
        .expect(200);
      expect(inPantry.body.data[0].food).toMatchObject({
        foodId,
        sourceType: "USER_DEFINED",
        createdBy: alice.userId,
      });
      await ctx.http().get(`/foods/${foodId}`).set(bob.auth).expect(200);

      const patch = await ctx
        .http()
        .patch(`/foods/${foodId}`)
        .set(bob.auth)
        .send({ foodName: "Mine" })
        .expect(403);
      expect(patch.body.error.message).toBe(
        "Only the user who created this food can change it",
      );
      await ctx.http().delete(`/foods/${foodId}`).set(bob.auth).expect(403);

      // Bob can stock the shared food in his own pantry too.
      const bobPantry = await createPantry(ctx, bob, "Bob's");
      await ctx
        .http()
        .post(`/pantries/${bobPantry}/foods`)
        .set(bob.auth)
        .send({ foodId, quantity: 1 })
        .expect(201);
    });

    it("filters by sourceType and mine", async () => {
      await createMinimal(alice, "Alice Soup");
      await createMinimal(bob, "Bob Stew");

      const userDefined = await ctx
        .http()
        .get("/foods?sourceType=USER_DEFINED")
        .set(alice.auth)
        .expect(200);
      expect(
        userDefined.body.data.map((f: { foodName: string }) => f.foodName),
      ).toEqual(["Alice Soup"]);

      const usda = await ctx
        .http()
        .get("/foods?sourceType=USDA_BRANDED")
        .set(alice.auth)
        .expect(200);
      expect(usda.body.meta.totalItems).toBe(8);

      const mine = await ctx
        .http()
        .get("/foods?mine=true")
        .set(alice.auth)
        .expect(200);
      expect(mine.body.meta.totalItems).toBe(1);

      const all = await ctx
        .http()
        .get("/foods?pageSize=100")
        .set(alice.auth)
        .expect(200);
      expect(all.body.meta.totalItems).toBe(9);

      // User-defined foods (no fdc_id) sort last by fdcId in either direction.
      const byFdc = await ctx
        .http()
        .get("/foods?sortBy=fdcId&sortOrder=desc&pageSize=100")
        .set(alice.auth)
        .expect(200);
      expect(byFdc.body.data.at(-1).foodName).toBe("Alice Soup");

      await ctx
        .http()
        .get("/foods?sourceType=HOMEMADE")
        .set(alice.auth)
        .expect(400);
      await ctx.http().get("/foods?mine=yes").set(alice.auth).expect(400);
    });

    it("brand food counts only include foods the caller can see", async () => {
      await createFood(alice, {
        foodName: "Private",
        brandId: BRANDS.generic.brandId,
      }).expect(201);
      const asAlice = await ctx
        .http()
        .get(`/brands/${BRANDS.generic.brandId}`)
        .set(alice.auth)
        .expect(200);
      const asBob = await ctx
        .http()
        .get(`/brands/${BRANDS.generic.brandId}`)
        .set(bob.auth)
        .expect(200);
      expect(asAlice.body.data.foodCount).toBe(asBob.body.data.foodCount + 1);
    });
  });

  describe("PATCH /foods/:foodId", () => {
    it("updates fields, clears optional ones, and replaces nutrients", async () => {
      const created = await createFood(alice, {
        foodName: "Granola",
        brandId: BRANDS.generic.brandId,
        servingSize: "55",
        servingSizeUnitId: UNITS.g.unitId,
        nutrients: [{ nutrientId: NUTRIENTS.energy.nutrientId, amount: 240 }],
      }).expect(201);
      const foodId = created.body.data.foodId as string;

      const renamed = await ctx
        .http()
        .patch(`/foods/${foodId}`)
        .set(alice.auth)
        .send({
          foodName: "Maple Granola",
          nutrients: [{ nutrientId: NUTRIENTS.sugars.nutrientId, amount: 12 }],
        })
        .expect(200);
      expect(renamed.body.data).toMatchObject({
        foodName: "Maple Granola",
        servingSize: "55.000",
      });
      expect(
        renamed.body.data.nutrients.map(
          (n: { nutrientName: string }) => n.nutrientName,
        ),
      ).toEqual(["Total sugars"]);

      const cleared = await ctx
        .http()
        .patch(`/foods/${foodId}`)
        .set(alice.auth)
        .send({
          brandId: null,
          servingSize: null,
          servingSizeUnitId: null,
          nutrients: [],
        })
        .expect(200);
      expect(cleared.body.data).toMatchObject({
        brand: null,
        servingSize: null,
        servingSizeUnit: null,
        nutrients: [],
      });
      expect(await ctx.prisma.foodNutrient.count({ where: { foodId } })).toBe(
        0,
      );
    });

    it("enforces the serving-size pair against the stored values", async () => {
      const created = await createFood(alice, {
        foodName: "Granola",
        servingSize: "55",
        servingSizeUnitId: UNITS.g.unitId,
      }).expect(201);
      const foodId = created.body.data.foodId as string;
      await ctx
        .http()
        .patch(`/foods/${foodId}`)
        .set(alice.auth)
        .send({ servingSize: null })
        .expect(400);
      await ctx
        .http()
        .patch(`/foods/${foodId}`)
        .set(alice.auth)
        .send({ servingSize: "60" })
        .expect(200);
      await ctx
        .http()
        .patch(`/foods/${foodId}`)
        .set(alice.auth)
        .send({ servingSizeUnitId: UNITS.ml.unitId })
        .expect(200);
    });

    it("rejects empty bodies, null names, and forbidden fields", async () => {
      const foodId = await createMinimal(alice);
      await ctx
        .http()
        .patch(`/foods/${foodId}`)
        .set(alice.auth)
        .send({})
        .expect(400);
      await ctx
        .http()
        .patch(`/foods/${foodId}`)
        .set(alice.auth)
        .send({ foodName: null })
        .expect(400);
      await ctx
        .http()
        .patch(`/foods/${foodId}`)
        .set(alice.auth)
        .send({ nutrients: null })
        .expect(400);
      await ctx
        .http()
        .patch(`/foods/${foodId}`)
        .set(alice.auth)
        .send({ fdcId: 5 })
        .expect(400);
      await ctx
        .http()
        .patch(`/foods/${foodId}`)
        .set(alice.auth)
        .send({ sourceType: "USDA_BRANDED" })
        .expect(400);
    });

    it("USDA foods are read-only (403); invisible foods are 404", async () => {
      const res = await ctx
        .http()
        .patch(`/foods/${FOODS.oats.foodId}`)
        .set(alice.auth)
        .send({ foodName: "Oats" })
        .expect(403);
      expect(res.body.error.message).toBe("USDA foods are read-only");
      await ctx
        .http()
        .delete(`/foods/${FOODS.oats.foodId}`)
        .set(alice.auth)
        .expect(403);

      const foodId = await createMinimal(alice);
      await ctx
        .http()
        .patch(`/foods/${foodId}`)
        .set(bob.auth)
        .send({ foodName: "X" })
        .expect(404);
      await ctx
        .http()
        .patch(`/foods/${randomUUID()}`)
        .set(alice.auth)
        .send({ foodName: "X" })
        .expect(404);
    });
  });

  describe("DELETE /foods/:foodId", () => {
    it("deletes the food and its nutrient rows", async () => {
      const created = await createFood(alice, {
        foodName: "Granola",
        nutrients: [{ nutrientId: NUTRIENTS.energy.nutrientId, amount: 240 }],
      }).expect(201);
      const foodId = created.body.data.foodId as string;

      await ctx.http().delete(`/foods/${foodId}`).set(bob.auth).expect(404);
      await ctx.http().delete(`/foods/${foodId}`).set(alice.auth).expect(204);
      await ctx.http().get(`/foods/${foodId}`).set(alice.auth).expect(404);
      expect(await ctx.prisma.foodNutrient.count({ where: { foodId } })).toBe(
        0,
      );
    });

    it("refuses while the food is in a pantry (409)", async () => {
      const foodId = await createMinimal(alice);
      const pantryId = await createPantry(ctx, alice);
      await ctx
        .http()
        .post(`/pantries/${pantryId}/foods`)
        .set(alice.auth)
        .send({ foodId, quantity: 1 })
        .expect(201);

      const res = await ctx
        .http()
        .delete(`/foods/${foodId}`)
        .set(alice.auth)
        .expect(409);
      expect(res.body.error.message).toMatch(/in 1 pantry/);

      await ctx
        .http()
        .delete(`/pantries/${pantryId}/foods/${foodId}`)
        .set(alice.auth)
        .expect(204);
      await ctx.http().delete(`/foods/${foodId}`).set(alice.auth).expect(204);
    });
  });
});
