import { randomUUID } from "node:crypto";

import { BRANDS, FOODS } from "../prisma/seed-data.js";
import {
  addMember,
  createPantry,
  createTestApp,
  registerUser,
  RegisteredUser,
  resetDatabase,
  TestContext,
} from "./utils/test-app.js";

describe("Pantry foods (e2e)", () => {
  let ctx: TestContext;
  let owner: RegisteredUser;
  let member: RegisteredUser;
  let outsider: RegisteredUser;
  let pantryId: string;
  let base: string;

  const add = (user: RegisteredUser, foodId: string, quantity: unknown) =>
    ctx.http().post(base).set(user.auth).send({ foodId, quantity });

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    owner = await registerUser(ctx);
    member = await registerUser(ctx);
    outsider = await registerUser(ctx);
    pantryId = await createPantry(ctx, owner);
    await addMember(ctx, owner, member, pantryId);
    base = `/pantries/${pantryId}/foods`;
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe("POST /pantries/:pantryId/foods", () => {
    it("adds a food with a decimal quantity and returns catalog details", async () => {
      const res = await add(owner, FOODS.oats.foodId, 2.5).expect(201);
      expect(res.body.data).toEqual({
        pantryId,
        foodId: FOODS.oats.foodId,
        quantity: "2.500",
        notes: null,
        food: {
          foodId: FOODS.oats.foodId,
          fdcId: FOODS.oats.fdcId,
          usdaDataType: "BRANDED",
          foodName: "Rolled Oats",
          brand: BRANDS.sunrise,
          barcode: null,
          category: { categoryId: expect.any(String), categoryName: "Cereal" },
          servingSize: "40.000",
          servingSizeUnit: {
            unitId: FOODS.oats.servingSizeUnit,
            unitName: "g",
          },
          lastSyncedAt: expect.any(String),
          sourceType: "USDA_BRANDED",
          createdBy: null,
          createdAt: expect.any(String),
        },
      });
    });

    it("accepts string quantities and zero", async () => {
      const res = await add(member, FOODS.milk.foodId, "0").expect(201);
      expect(res.body.data.quantity).toBe("0.000");
      const res2 = await add(member, FOODS.rice.foodId, "123456789.125").expect(
        201,
      );
      expect(res2.body.data.quantity).toBe("123456789.125");
    });

    it.each([
      ["negative", -1],
      ["negative string", "-0.5"],
      ["too many decimals", "1.2345"],
      ["too many integer digits", "1234567890"],
      ["not a number", "abc"],
      ["exponent", "1e3"],
      ["boolean", true],
      ["missing", undefined],
    ])("rejects an invalid quantity (%s)", async (_label, quantity) => {
      const res = await add(owner, FOODS.oats.foodId, quantity).expect(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(res.body.error.details[0].field).toBe("quantity");
    });

    it("composite key: the same food can't be added twice (409)", async () => {
      await add(owner, FOODS.oats.foodId, 1).expect(201);
      const res = await add(member, FOODS.oats.foodId, 3).expect(409);
      expect(res.body.error.message).toMatch(/already in the pantry/);
      // The same food in a different pantry is fine.
      const otherPantry = await createPantry(ctx, owner, "Other");
      await ctx
        .http()
        .post(`/pantries/${otherPantry}/foods`)
        .set(owner.auth)
        .send({ foodId: FOODS.oats.foodId, quantity: 1 })
        .expect(201);
    });

    it("returns 404 for a food that is not in the catalog and 400 for a bad id", async () => {
      const res = await add(owner, randomUUID(), 1).expect(404);
      expect(res.body.error.message).toBe("Food not found");
      await add(owner, "nope", 1).expect(400);
    });

    it("outsiders get 404 and cannot add foods", async () => {
      await add(outsider, FOODS.oats.foodId, 1).expect(404);
      expect(await ctx.prisma.pantryFood.count()).toBe(0);
    });
  });

  describe("GET /pantries/:pantryId/foods", () => {
    beforeEach(async () => {
      await add(owner, FOODS.oats.foodId, "3").expect(201);
      await add(owner, FOODS.milk.foodId, "1.5").expect(201);
      await add(owner, FOODS.tuna.foodId, "6").expect(201);
    });

    it("lists foods sorted by name with pagination metadata", async () => {
      const res = await ctx
        .http()
        .get(`${base}?pageSize=2`)
        .set(member.auth)
        .expect(200);
      expect(res.body.meta).toEqual({
        page: 1,
        pageSize: 2,
        totalItems: 3,
        totalPages: 2,
      });
      expect(
        res.body.data.map(
          (f: { food: { foodName: string } }) => f.food.foodName,
        ),
      ).toEqual(["Chunk Light Tuna in Water", "Rolled Oats"]);
    });

    it("sorts by quantity and filters by search and brand", async () => {
      const byQty = await ctx
        .http()
        .get(`${base}?sortBy=quantity&sortOrder=desc`)
        .set(owner.auth)
        .expect(200);
      expect(
        byQty.body.data.map((f: { quantity: string }) => f.quantity),
      ).toEqual(["6.000", "3.000", "1.500"]);

      const search = await ctx
        .http()
        .get(`${base}?search=MILK`)
        .set(owner.auth)
        .expect(200);
      expect(search.body.data).toHaveLength(1);

      const brand = await ctx
        .http()
        .get(`${base}?brandId=${BRANDS.sunrise.brandId}`)
        .set(owner.auth)
        .expect(200);
      expect(brand.body.meta.totalItems).toBe(2);
    });

    it("GET one food; 404 when not in this pantry; outsiders get 404", async () => {
      const res = await ctx
        .http()
        .get(`${base}/${FOODS.tuna.foodId}`)
        .set(member.auth)
        .expect(200);
      expect(res.body.data.quantity).toBe("6.000");
      await ctx
        .http()
        .get(`${base}/${FOODS.banana.foodId}`)
        .set(member.auth)
        .expect(404);
      await ctx
        .http()
        .get(`${base}/${FOODS.tuna.foodId}`)
        .set(outsider.auth)
        .expect(404);
      await ctx.http().get(base).set(outsider.auth).expect(404);
    });
  });

  describe("PATCH /pantries/:pantryId/foods/:foodId", () => {
    beforeEach(async () => {
      await add(owner, FOODS.oats.foodId, "3").expect(201);
    });

    it("members can set the quantity, including to 0", async () => {
      const res = await ctx
        .http()
        .patch(`${base}/${FOODS.oats.foodId}`)
        .set(member.auth)
        .send({ quantity: "7.25" })
        .expect(200);
      expect(res.body.data.quantity).toBe("7.250");

      const zero = await ctx
        .http()
        .patch(`${base}/${FOODS.oats.foodId}`)
        .set(member.auth)
        .send({ quantity: 0 })
        .expect(200);
      expect(zero.body.data.quantity).toBe("0.000");
    });

    it("rejects negative quantities and extra fields", async () => {
      await ctx
        .http()
        .patch(`${base}/${FOODS.oats.foodId}`)
        .set(owner.auth)
        .send({ quantity: -2 })
        .expect(400);
      await ctx
        .http()
        .patch(`${base}/${FOODS.oats.foodId}`)
        .set(owner.auth)
        .send({ quantity: 1, foodId: FOODS.milk.foodId })
        .expect(400);
    });

    it("404 for foods not in the pantry and for outsiders", async () => {
      await ctx
        .http()
        .patch(`${base}/${FOODS.milk.foodId}`)
        .set(owner.auth)
        .send({ quantity: 1 })
        .expect(404);
      await ctx
        .http()
        .patch(`${base}/${FOODS.oats.foodId}`)
        .set(outsider.auth)
        .send({ quantity: 1 })
        .expect(404);
    });
  });

  describe("POST /pantries/:pantryId/foods/:foodId/consume", () => {
    beforeEach(async () => {
      await add(owner, FOODS.eggs.foodId, "12").expect(201);
    });

    it("decrements the quantity", async () => {
      const res = await ctx
        .http()
        .post(`${base}/${FOODS.eggs.foodId}/consume`)
        .set(member.auth)
        .send({ amount: 2.5 })
        .expect(200);
      expect(res.body.data).toEqual({
        pantryId,
        foodId: FOODS.eggs.foodId,
        consumed: "2.500",
        quantity: "9.500",
        removed: false,
      });
    });

    it("removes the row when the quantity reaches zero", async () => {
      const res = await ctx
        .http()
        .post(`${base}/${FOODS.eggs.foodId}/consume`)
        .set(owner.auth)
        .send({ amount: "12" })
        .expect(200);
      expect(res.body.data).toMatchObject({ quantity: "0.000", removed: true });
      await ctx
        .http()
        .get(`${base}/${FOODS.eggs.foodId}`)
        .set(owner.auth)
        .expect(404);
    });

    it("refuses to consume more than is available (409) and leaves the quantity unchanged", async () => {
      const res = await ctx
        .http()
        .post(`${base}/${FOODS.eggs.foodId}/consume`)
        .set(owner.auth)
        .send({ amount: "12.001" })
        .expect(409);
      expect(res.body.error.message).toMatch(/only 12\.000 available/);
      const row = await ctx.prisma.pantryFood.findFirstOrThrow();
      expect(row.quantity.toString()).toBe("12");
    });

    it("rejects zero/negative amounts and is safe under concurrent requests", async () => {
      await ctx
        .http()
        .post(`${base}/${FOODS.eggs.foodId}/consume`)
        .set(owner.auth)
        .send({ amount: 0 })
        .expect(400);
      await ctx
        .http()
        .post(`${base}/${FOODS.eggs.foodId}/consume`)
        .set(owner.auth)
        .send({ amount: -1 })
        .expect(400);

      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          ctx
            .http()
            .post(`${base}/${FOODS.eggs.foodId}/consume`)
            .set(owner.auth)
            .send({ amount: 5 }),
        ),
      );
      const ok = results.filter((r) => r.status === 200).length;
      const conflicts = results.filter((r) => r.status === 409).length;
      expect(ok).toBe(2);
      expect(conflicts).toBe(3);
      const row = await ctx.prisma.pantryFood.findFirstOrThrow();
      expect(row.quantity.toString()).toBe("2");
    });

    it("404 for outsiders and for foods not in the pantry", async () => {
      await ctx
        .http()
        .post(`${base}/${FOODS.eggs.foodId}/consume`)
        .set(outsider.auth)
        .send({ amount: 1 })
        .expect(404);
      await ctx
        .http()
        .post(`${base}/${FOODS.milk.foodId}/consume`)
        .set(owner.auth)
        .send({ amount: 1 })
        .expect(404);
    });
  });

  describe("DELETE /pantries/:pantryId/foods/:foodId", () => {
    it("members can remove a food; second delete is 404; outsiders get 404", async () => {
      await add(owner, FOODS.banana.foodId, "4").expect(201);
      await ctx
        .http()
        .delete(`${base}/${FOODS.banana.foodId}`)
        .set(outsider.auth)
        .expect(404);
      await ctx
        .http()
        .delete(`${base}/${FOODS.banana.foodId}`)
        .set(member.auth)
        .expect(204);
      await ctx
        .http()
        .delete(`${base}/${FOODS.banana.foodId}`)
        .set(member.auth)
        .expect(404);
      expect(await ctx.prisma.pantryFood.count()).toBe(0);
    });
  });
});
