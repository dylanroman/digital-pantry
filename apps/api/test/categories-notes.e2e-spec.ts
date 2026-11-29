import { randomUUID } from "node:crypto";

import { FOODS } from "../prisma/seed-data.js";
import usdaCategories from "../prisma/data/usda-branded-food-categories.json" with { type: "json" };
import {
  createPantry,
  createTestApp,
  registerUser,
  type RegisteredUser,
  resetDatabase,
  type TestContext,
} from "./utils/test-app.js";

describe("USDA categories (e2e)", () => {
  let ctx: TestContext;
  let user: RegisteredUser;

  const categoryId = async (name: string) =>
    (
      await ctx.prisma.category.findUniqueOrThrow({
        where: { categoryName: name },
      })
    ).categoryId;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    user = await registerUser(ctx);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("lists the USDA categories loaded by the migration", async () => {
    const res = await ctx
      .http()
      .get("/categories?pageSize=100")
      .set(user.auth)
      .expect(200);
    expect(res.body.meta.totalItems).toBeGreaterThanOrEqual(
      usdaCategories.categories.length,
    );
    const names = res.body.data.map(
      (c: { categoryName: string }) => c.categoryName,
    );
    expect(names[0]).toBe("Alcohol");

    const search = await ctx
      .http()
      .get("/categories?search=cereal")
      .set(user.auth)
      .expect(200);
    expect(
      search.body.data.map((c: { categoryName: string }) => c.categoryName),
    ).toContain("Cereal");

    const one = await ctx
      .http()
      .get(`/categories/${await categoryId("Cheese")}`)
      .set(user.auth)
      .expect(200);
    expect(one.body.data.categoryName).toBe("Cheese");
    await ctx
      .http()
      .get(`/categories/${randomUUID()}`)
      .set(user.auth)
      .expect(404);
  });

  it("foods include their category and can be filtered by it", async () => {
    const detail = await ctx
      .http()
      .get(`/foods/${FOODS.oats.foodId}`)
      .set(user.auth)
      .expect(200);
    expect(detail.body.data.category).toMatchObject({ categoryName: "Cereal" });

    const cereal = await categoryId("Cereal");
    const res = await ctx
      .http()
      .get(`/foods?categoryId=${cereal}`)
      .set(user.auth)
      .expect(200);
    expect(res.body.data.map((f: { foodName: string }) => f.foodName)).toEqual([
      "Rolled Oats",
    ]);
  });

  it("custom foods can only use USDA categories, and can change or clear them", async () => {
    const snacks = await categoryId("Other Snacks");
    const created = await ctx
      .http()
      .post("/foods")
      .set(user.auth)
      .send({ foodName: "Trail Mix", categoryId: snacks })
      .expect(201);
    expect(created.body.data.category).toEqual({
      categoryId: snacks,
      categoryName: "Other Snacks",
    });

    const unknown = await ctx
      .http()
      .post("/foods")
      .set(user.auth)
      .send({ foodName: "Made Up", categoryId: randomUUID() })
      .expect(404);
    expect(unknown.body.error.message).toBe("Category not found");
    // Categories can't be created through the API.
    await ctx
      .http()
      .post("/categories")
      .set(user.auth)
      .send({ categoryName: "Mine" })
      .expect(404);

    const foodId = created.body.data.foodId as string;
    const candy = await categoryId("Candy");
    const changed = await ctx
      .http()
      .patch(`/foods/${foodId}`)
      .set(user.auth)
      .send({ categoryId: candy })
      .expect(200);
    expect(changed.body.data.category.categoryName).toBe("Candy");
    const cleared = await ctx
      .http()
      .patch(`/foods/${foodId}`)
      .set(user.auth)
      .send({ categoryId: null })
      .expect(200);
    expect(cleared.body.data.category).toBeNull();
  });

  it("a category in use can't be deleted", async () => {
    const cereal = await categoryId("Cereal");
    await expect(
      ctx.prisma.category.delete({ where: { categoryId: cereal } }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("pantry foods can be filtered by category", async () => {
    const pantryId = await createPantry(ctx, user);
    for (const food of [FOODS.oats, FOODS.milk]) {
      await ctx
        .http()
        .post(`/pantries/${pantryId}/foods`)
        .set(user.auth)
        .send({ foodId: food.foodId, quantity: 1 })
        .expect(201);
    }
    const res = await ctx
      .http()
      .get(`/pantries/${pantryId}/foods?categoryId=${await categoryId("Milk")}`)
      .set(user.auth)
      .expect(200);
    expect(res.body.data.map((f: { foodId: string }) => f.foodId)).toEqual([
      FOODS.milk.foodId,
    ]);
  });
});

describe("Pantry item notes (e2e)", () => {
  let ctx: TestContext;
  let user: RegisteredUser;
  let base: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    user = await registerUser(ctx);
    base = `/pantries/${await createPantry(ctx, user)}/foods`;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("adds, edits, and clears a note", async () => {
    const added = await ctx
      .http()
      .post(base)
      .set(user.auth)
      .send({ foodId: FOODS.oats.foodId, quantity: 2, notes: "  Top shelf  " })
      .expect(201);
    expect(added.body.data.notes).toBe("Top shelf");

    const edited = await ctx
      .http()
      .patch(`${base}/${FOODS.oats.foodId}`)
      .set(user.auth)
      .send({ notes: "Opened Monday" })
      .expect(200);
    expect(edited.body.data).toMatchObject({
      notes: "Opened Monday",
      quantity: "2.000",
    });

    const both = await ctx
      .http()
      .patch(`${base}/${FOODS.oats.foodId}`)
      .set(user.auth)
      .send({ quantity: "1.5", notes: "Half left" })
      .expect(200);
    expect(both.body.data).toMatchObject({
      notes: "Half left",
      quantity: "1.500",
    });

    for (const notes of [null, "   "]) {
      await ctx
        .http()
        .patch(`${base}/${FOODS.oats.foodId}`)
        .set(user.auth)
        .send({ notes: "temp" })
        .expect(200);
      const cleared = await ctx
        .http()
        .patch(`${base}/${FOODS.oats.foodId}`)
        .set(user.auth)
        .send({ notes })
        .expect(200);
      expect(cleared.body.data.notes).toBeNull();
    }
    expect(await ctx.prisma.pantryFoodNote.count()).toBe(0);
  });

  it("blank notes on add mean no note; foods without notes return null", async () => {
    const res = await ctx
      .http()
      .post(base)
      .set(user.auth)
      .send({ foodId: FOODS.milk.foodId, quantity: 1, notes: "  " })
      .expect(201);
    expect(res.body.data.notes).toBeNull();
    const list = await ctx.http().get(base).set(user.auth).expect(200);
    expect(list.body.data[0].notes).toBeNull();
  });

  it("validates notes and requires something to update", async () => {
    await ctx
      .http()
      .post(base)
      .set(user.auth)
      .send({ foodId: FOODS.oats.foodId, quantity: 1 })
      .expect(201);
    await ctx
      .http()
      .patch(`${base}/${FOODS.oats.foodId}`)
      .set(user.auth)
      .send({ notes: "x".repeat(501) })
      .expect(400);
    await ctx
      .http()
      .patch(`${base}/${FOODS.oats.foodId}`)
      .set(user.auth)
      .send({ notes: 5 })
      .expect(400);
    const empty = await ctx
      .http()
      .patch(`${base}/${FOODS.oats.foodId}`)
      .set(user.auth)
      .send({})
      .expect(400);
    expect(empty.body.error.details[0].messages[0]).toBe(
      "Provide quantity and/or notes",
    );
    await ctx
      .http()
      .patch(`${base}/${randomUUID()}`)
      .set(user.auth)
      .send({ notes: "x" })
      .expect(404);
  });

  it("the note goes with the pantry item when it's used up or removed", async () => {
    await ctx
      .http()
      .post(base)
      .set(user.auth)
      .send({ foodId: FOODS.oats.foodId, quantity: 1, notes: "a" })
      .expect(201);
    await ctx
      .http()
      .post(`${base}/${FOODS.oats.foodId}/consume`)
      .set(user.auth)
      .send({ amount: 1 })
      .expect(200);
    await ctx
      .http()
      .post(base)
      .set(user.auth)
      .send({ foodId: FOODS.milk.foodId, quantity: 1, notes: "b" })
      .expect(201);
    await ctx
      .http()
      .delete(`${base}/${FOODS.milk.foodId}`)
      .set(user.auth)
      .expect(204);
    expect(await ctx.prisma.pantryFoodNote.count()).toBe(0);
  });

  it("the database enforces the 1-500 character rule", async () => {
    await ctx
      .http()
      .post(base)
      .set(user.auth)
      .send({ foodId: FOODS.oats.foodId, quantity: 1 })
      .expect(201);
    const pantryId = base.split("/")[2];
    await expect(
      ctx.prisma.pantryFoodNote.create({
        data: { pantryId, foodId: FOODS.oats.foodId, note: "" },
      }),
    ).rejects.toThrow(/pantry_food_note_length/);
  });
});
